"""KSFO Boarding Areas A and G: two long flat piers with three raised ovals each, and the white glass-topped blocks across their roots.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    scripts/scenery/blender-job.ps1 scripts/scenery/ksfo/boarding_areas.py --out .tmp/routed/ksfo-ga/out --terminal-1 <terminal-1.glb>

    --out DIR         where both GLBs, their measures and any stills go
    --terminal-1 GLB  Terminal 1's model, which gate 9 reads: scenery/KSFO/terminal-1.glb once it is there
    --views a,b       also render these stills, or "all"
    --no-build        measure and render the GLBs already in --out
    --install         put both GLBs and their entries into scenery/KSFO, if every measure passes
    --draft           end well though a measure fails, so that a builder sends the files back
    --prove           build known faults (BREAKS) and show that the gate named beside each one fails

How it is put together: one script builds both, from two tables of numbers, AREA_A and AREA_G; nothing else tells them apart. All roofs of one model
lie side by side in one plan (Plan), which is cut into triangles once. A Mass is one roof: its outline and its flat parts (Facet). A wall stands
wherever two neighbours differ in height, so the building is one closed shape with no face inside it, and no roof runs on under what stands on it.
Walls carry glass as sunk cells and everything flush as flat ones (Cell). The open storey is cut out of the underside (Zone), with a dark floor
and columns of their own.

Four pictures, the same in both files, all drawn here: a tile of the piers' panels, one of the blocks', one sheet with every kind of glass (DRAWINGS)
and that glass's light at night. Bars, teal rows and joints are in the pictures alone; bars keep a tenth of the glass's reflection, by the sheet's
alpha (dull_bars). The picture of the light has pages, one over the other, each laid out as the sheet: for dark, lit and dim panes (draw_light).
A pane picks its page by a whole number added to its place up the sheet (UNLIT, LIT_PAGE or DIM), which the day's picture, wrapping, does not notice;
a scale and a shift in the file make a page of it for the light (place_light). Walls that the apron's masts light glow evenly (WALL_GLOW).

Axes: metres. s is +X, outward along the pier. t runs across it toward the airfield: +Y on A and -Y on G, whose model is the mirror image. All points
are given as s, t and h, over 2.5 m elevation, or for the block as u and v, which pier() turns into s and t. Shell.solid() alone turns them into the
model's own numbers and turns the faces of the mirrored model round.

Sources: "brief" is docs/modelling/briefs/ksfo-boarding-areas-g-a.md, whose tables give the sizes. L is lidar, M a solved photo, F judged by eye, D
read in the running app, S chosen because no source shows it.
"""

import argparse
import copy
import functools
import itertools
import json
import math
import shutil
import struct
import sys
import zlib
from collections import defaultdict
from itertools import pairwise
from pathlib import Path
from types import SimpleNamespace
from typing import NamedTuple

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, measure, textures, views
from common.mesh import GROUND_ROWS, Solid, ground_shade, normalised, to_object

AIRPORT = "KSFO"
LOW = -5.0  # the skirt (brief)
ROOT_HALF = math.sqrt(0.5)  # the piers leave the blocks at 45 degrees


def pier(u, v):
    """s and t of a point of the terminal's frame; on G the same numbers hold with u mirrored (brief)."""
    return ROOT_HALF * ((u - 185.8) - v), ROOT_HALF * ((u - 185.8) + v)


def terminal(s, t):
    """u and v of a point of the pier."""
    return 185.8 + ROOT_HALF * (s + t), ROOT_HALF * (t - s)


# ================================================================ paints
MATERIALS = {  # colour, roughness, reflection, tint of the reflection (brief, "Materials")
    "white_panel": ("#E6E6E1", 0.45, 1.0, (1, 1, 1)),
    "pier_panel": ("#B7BABC", 0.55, 1.0, (1, 1, 1)),
    "pier_lit": ("#B7BABC", 0.55, 1.0, (1, 1, 1)),  # the same paint where the apron's masts light it at night
    "roof_pale": ("#B9B4A8", 0.90, 1.0, (1, 1, 1)),
    "rib_metal": ("#989CA0", 0.60, 1.0, (1, 1, 1)),
    "bridge_box": ("#ACACA9", 0.60, 1.0, (1, 1, 1)),
    "bay_glass": ("#FFFFFF", 0.15, 0.3, (7.667,) * 3),  # the glass's own colours are in its picture
    "block_glass": ("#FFFFFF", 0.15, 0.3, (7.667,) * 3),
    "dark_gap": ("#3A3C3E", 0.90, 0.3, (1, 1, 1)),
}
PLAIN = "roof_pale", "rib_metal", "bridge_box", "dark_gap"  # these never get a picture
PANELS, GLASSES = ("white_panel", "pier_panel", "pier_lit"), ("bay_glass", "block_glass")
PIER_TILE = (7.925, 12.20), (6.10, 6.20)  # metres one tile covers along a wall and up it, each with the place where one begins (M)
BLOCK_TILE = (12.12, 12.0), (129.7, 86.65), 19.80  # M: its size; where one begins along u, along v, at a window's edge, and in height
OVAL_TILE_FROM = 21.4  # a strong level joint of the ovals and houses (M)
PIER_JOINTS, PIER_PIXELS = ((0.05, 0.80), (0.03, 0.92)), 512  # width and tone: every 7.925 m and at the ledges; halfway between (M; brief)
BLOCK_JOINT, BLOCK_PIXELS, BLOCK_PANELS = (0.03, 0.92), 1024, (4, 8)  # the look guide's; panels side by side and one over the other in a tile
PIER_SPOT, BLOCK_SPOT = (0.25, 0.125), (0.125, 0.0625)  # places on the tiles in the middle of a panel, for faces without joints


class Look(NamedTuple):
    """What a face looks like: its material, how light it is beside the material's colour, one number or a tint, its place on the material's
    picture as a function of a corner, and for a round wall its centre in the plan and 1, or -1 for a hollow one."""

    material: str
    tone: object = 1.0
    drawn: object = None
    bend: tuple = ()


def tint(material, colour):
    """The vertex colour that turns a material's colour into another."""
    wanted, base = (textures.to_linear(textures.rgb(c)) for c in (colour, MATERIALS[material][0]))
    return tuple(wanted / base)


WHITE, PANEL, LIT, ROOF, RIB, BOX, BAY, WINDOW, DARK = (Look(name) for name in MATERIALS)
PLAIN_PANEL = PANEL._replace(drawn=lambda _: PIER_SPOT)  # copings, eave and bands: a spot of the tile without a joint
ROOF_DARK = ROOF._replace(tone=tint("roof_pale", "#7F7B73"))  # step roof, fan and the lower west roofs (M)
PLAIN_WHITE = WHITE._replace(drawn=lambda _: BLOCK_SPOT)
TAN = PLAIN_WHITE._replace(tone=tint("white_panel", "#DAD3C3"))  # M, April 2018: the closed panels of the west ends, in the sun
# Closed panels on the cab's side (M, September 2025): 0.55 of the white wall's light at the east ends, 0.46 in the step wall and A's glass storey.
EAST_TAN = PLAIN_WHITE._replace(tone=tint("white_panel", "#BAB8B3"))
STEP_PANEL = PLAIN_WHITE._replace(tone=tint("white_panel", "#AAA8A6"))
LINK_LINE = PLAIN_WHITE._replace(tone=0.70)  # F: the two ledges along the link's outer wall
JOINT_WALL = BOX._replace(tone=0.85)  # M, September 2025: the piece at the interim walkway has 0.71 of the pier wall's light
LOUVRE = RIB._replace(tone=0.60)  # M
UPPER = PLAIN_PANEL._replace(material="pier_lit")  # the pale band round the top of A's bridge boxes (M)
# The sills of the step wall's panels, and the dark joint under that band (M). Both are seen at a small angle, where a wall's paint mirrors the bright
# sky and draws a pale line however dark its tone is: at 0.25 and 0.35 both still did (D). These two are matt.
BOX_LEDGE, STEP_SILL = DARK, ROOF_DARK
EAVE_UNDER = PLAIN_PANEL._replace(tone=0.75)
WHITE_UNDER = PLAIN_WHITE._replace(tone=0.80)


def on_tile(tile, along):
    """A point's place on a wall's tile. along gives how far along the wall it is."""
    (wide, first), (high, foot) = tile
    return lambda p: ((along(p) - first) / wide, (p[2] - foot) / high)


def pier_tile(out):
    return on_tile(PIER_TILE, (lambda p: p[0]) if abs(out[1]) > abs(out[0]) else (lambda p: p[1] + PIER_TILE[0][1]))


def oval_tile(middle):
    """The grid of an oval or a house begins in the middle of its long sides (M)."""
    tile = (PIER_TILE[0][0], 0.0), (PIER_TILE[1][0], OVAL_TILE_FROM)
    return lambda out: on_tile(tile, (lambda p: p[0] - middle) if abs(out[1]) > abs(out[0]) else (lambda p: p[1]))


def block_tile(out):
    du, dv = ROOT_HALF * (out[0] + out[1]), ROOT_HALF * (out[1] - out[0])
    (wide, high), starts, foot = BLOCK_TILE
    if min(abs(du), abs(dv)) < 0.05:
        axis = int(abs(du) > abs(dv))
        return on_tile(((wide, starts[axis]), (high, foot)), lambda p: terminal(p[0], p[1])[axis])
    around = lambda p: FAN_RADIUS * math.atan2(terminal(p[0], p[1])[1], terminal(p[0], p[1])[0] - FAN_CENTRE_U)
    return on_tile(((wide, 0.0), (high, foot)), around)


# ================================================================ the glass picture
class Part(NamedTuple):
    """A piece of the glass picture in metres of the sheet: its lower left corner, how wide and how high it is."""

    x: float
    y: float
    wide: float
    high: float

    def rows(self, low, high):
        """The piece's rows from low to high alone."""
        return self._replace(y=self.y + low, high=high - low)

    def column(self, number, count):
        """One of so many equal columns of the piece."""
        return self._replace(x=self.x + number * self.wide / count, wide=self.wide / count)


class Drawing(NamedTuple):
    """What one piece of the glass picture shows, in metres from its lower left corner: its size on a wall, the panels behind the glass (from, to
    and colour), its level and its upright bars (place and width), and their colour; at night its light at a storey's head and the light's colour,
    and where a storey begins over another."""

    part: Part
    size: tuple
    panels: tuple
    levels: tuple
    uprights: tuple
    bars: str
    light: tuple = (0.0, (1.0, 1.0, 1.0))
    storeys: tuple = ()


GLASS_PIXELS, GLASS_SHEET, GUTTER = 64, (32.0, 16.0), 0.22  # pixels a metre; the sheet's metres; how far a piece's edge runs on round it
GLASS, TEAL, BLOCK_TEAL, BAY_BARS, BLOCK_BARS = "#1E3034", "#4F827F", "#5C918B", "#A8AEB2", "#C9CCC9"  # M (brief, "Materials")
PALE_LIGHT = "#AEB7BB"  # M, April 2018: the step roof's skylights are pale, 2.9 times as light as the roof round them; the fan's strip is dark
PANE_VARIES = 0.07  # how much lighter or darker one pane is: 1.5 L* each way (brief)
SHINE_LEFT = 0.10  # how much of the glass's reflection a bar keeps (brief)
BAY_H, STRIP_H, STRIP_FOOT, LOW_WINDOW, HIGH_WINDOW = (6.35, 16.90), (12.45, 16.90), (4.80, 6.05), (6.40, 9.10), (12.45, 15.20)
TEAL_ROW, UNDER_TEAL = (11.45, 12.15), ((11.40, 12.21), (10.86, 11.42))  # M; where it is missing: the rows it leaves, and those drawn there instead
HEAVY, THIN, MORE = (9.27, 12.31, 15.36), (7.00, 10.80, 13.05), (8.50, 14.65)  # heights of the level bars; MORE on all walls but one (M)
HEAVY_BAR, THIN_BAR, BETWEEN_MODULES, MIDDLE_BAR = 0.20, 0.06, 0.44, 0.25  # M
HALF, THIN_AT, FIELD, END_FIELD = 7.925, (3.40, 4.55), 3.9625, 3.80  # half a module; its thin uprights; a field of the strip, of the pier's end
PANE = 3.03  # M: a pane of the blocks
BLOCK_UPRIGHT, BLOCK_LEVEL = 0.16, 0.22  # M, April 2018: 0.12 and 0.14 to 0.22 of the wall's own light; the brief has 0.08
LOWER_ROWS = (0.09, 0.28, 0.35, 0.71, 0.79, 0.94, 1.0), (0, 2, 3, 6), 0.53  # M: rows' ends from the head; which are teal; one bar more
STORE_HIGH, SKYLIGHT_BAR = 3.70, 1.30  # how far down from the eave the glass storey's picture reaches; M

# Light at night, linear (brief, "Night"; colours: look guide, section 7)
NEUTRAL, COOL, MASTS = (1.0, 0.84, 0.64), (0.82, 0.88, 1.0), (1.0, 0.95, 0.86)  # MASTS: the apron's
BAY_LIGHT = 0.75  # bays, high strips and pier ends, at a storey's head: as bright as the International Terminal's hall (owner, 2026-12-28)
DIM_PART = 0.35 / 0.55  # of that, what one module in seven has (brief)
SMALL_LIGHT, STORE_LIGHT, WINDOW_LIGHT = 0.30, 0.30, 0.40  # the piers' small windows; the glass storey; the blocks' windows
SILL_LIGHT = 0.65  # of the light at a storey's head, what is left at its foot
TEAL_LIGHT = {TEAL: 0.0, BLOCK_TEAL: 1 / 3}  # of the light of the glass beside them, what the closed teal panels have
WALL_GLOW = {"pier_lit": 0.045, "bridge_box": 0.030}  # times MASTS


def bay_bars(more):
    """The level bars of a bay, from its foot."""
    return tuple((h - BAY_H[0], wide) for places, wide in ((HEAVY, HEAVY_BAR), (THIN + more, THIN_BAR)) for h in places)


def lower_rows(high):
    """The teal rows of a block's lower window and the bars between its rows, from its foot."""
    ends, teal, more = LOWER_ROWS
    up = [high * (1 - x) for x in (0.0, *ends)]
    return tuple((up[k + 1], up[k], BLOCK_TEAL) for k in teal), tuple((h, BLOCK_LEVEL) for h in (*up[1:-1], high * (1 - more)))


def every(step, count, wide):
    """Upright bars from one edge of a piece to the other."""
    return tuple((k * step, wide) for k in range(count + 1))


BAY_UPRIGHTS = (0.0, BETWEEN_MODULES), *((x, THIN_BAR) for x in THIN_AT), (HALF, MIDDLE_BAR)
BAY_TEAL = ((TEAL_ROW[0] - BAY_H[0], TEAL_ROW[1] - BAY_H[0], TEAL),)
BAY_HIGH, LOWER_HIGH, UPPER_HIGH, SMALL_HIGH = BAY_H[1] - BAY_H[0], 8.80, 2.85, 2.75
BAY_NIGHT = (BAY_LIGHT, NEUTRAL), tuple(h - BAY_H[0] for h in HEAVY)  # a storey ends at each ledge
SMALL_NIGHT, WINDOW_NIGHT = (SMALL_LIGHT, NEUTRAL), (WINDOW_LIGHT, COOL)
SMALL_UPRIGHTS = (1.175, THIN_BAR), (4.55, MIDDLE_BAR)  # M: the thin one stands on the bays' grid
DRAWINGS = {  # half a module of a bay, a third to half of a block's window: walls repeat them, mirrored where the wall is
    "barred": Drawing(Part(0.25, 0.25, HALF, BAY_HIGH), (HALF, BAY_HIGH), BAY_TEAL, bay_bars(MORE), BAY_UPRIGHTS, BAY_BARS, *BAY_NIGHT),
    "clear": Drawing(Part(8.675, 0.25, HALF, BAY_HIGH), (HALF, BAY_HIGH), BAY_TEAL, bay_bars(()), BAY_UPRIGHTS, BAY_BARS, *BAY_NIGHT),
    "end": Drawing(
        Part(17.1, 0.25, END_FIELD, BAY_HIGH), (END_FIELD, BAY_HIGH), (), bay_bars(MORE), every(END_FIELD, 1, HEAVY_BAR), BAY_BARS, *BAY_NIGHT
    ),
    "strip": Drawing(
        Part(0.25, 11.3, HALF, 4.45), (HALF, 4.45), (), ((HEAVY[2] - STRIP_H[0], HEAVY_BAR),), every(FIELD, 2, THIN_BAR), BAY_BARS,
        BAY_NIGHT[0], (HEAVY[2] - STRIP_H[0],),
    ),
    "foot": Drawing(Part(27.95, 4.65, 3.80, 1.25), (FIELD, 1.25), (), (), every(FIELD, 1, THIN_BAR), BAY_BARS),
    "clear window": Drawing(
        Part(21.4, 9.5, 4.55, SMALL_HIGH), (4.55, SMALL_HIGH), (), ((0.55, THIN_BAR),), SMALL_UPRIGHTS, BAY_BARS, SMALL_NIGHT
    ),
    "barred window": Drawing(
        Part(27.95, 6.4, 3.80, SMALL_HIGH), (4.55, SMALL_HIGH), (), ((0.55, THIN_BAR), (2.10, THIN_BAR)), SMALL_UPRIGHTS, BAY_BARS, SMALL_NIGHT
    ),
    "store": Drawing(
        Part(8.675, 11.3, 3 * PANE, STORE_HIGH), (3 * PANE, STORE_HIGH), (), ((2.70, BLOCK_UPRIGHT),), every(PANE, 3, BLOCK_UPRIGHT), BLOCK_BARS,
        (STORE_LIGHT, NEUTRAL),
    ),
    "lower": Drawing(
        Part(21.4, 0.25, 2 * PANE, LOWER_HIGH), (2 * PANE, LOWER_HIGH), *lower_rows(LOWER_HIGH), every(PANE, 2, BLOCK_UPRIGHT), BLOCK_BARS,
        WINDOW_NIGHT, (LOWER_HIGH * (1 - LOWER_ROWS[2]),),
    ),
    "upper": Drawing(
        Part(18.26, 12.7, 3 * PANE, UPPER_HIGH), (3 * PANE, UPPER_HIGH), ((UPPER_HIGH / 2, UPPER_HIGH, BLOCK_TEAL),),
        ((UPPER_HIGH / 2, BLOCK_UPRIGHT),), every(PANE, 3, BLOCK_UPRIGHT), BLOCK_BARS, WINDOW_NIGHT,
    ),
    "skylight": Drawing(Part(27.95, 0.25, 3.80, 3.90), (3.90, 3.90), (), (), every(SKYLIGHT_BAR, 3, THIN_BAR), BLOCK_BARS),
    "pale skylight": Drawing(Part(27.95, 9.7, 3.80, 2.70), (3.90, 2.70), ((0.0, 2.70, PALE_LIGHT),), (), (), BLOCK_BARS),
    "teal window": Drawing(  # M, September 2025 and April 2018: a closed teal panel behind the glass, over a dark foot
        Part(27.95, 12.90, 3.80, SMALL_HIGH), (4.55, SMALL_HIGH), ((0.55, SMALL_HIGH, TEAL),), ((0.55, THIN_BAR),), SMALL_UPRIGHTS, BAY_BARS,
        SMALL_NIGHT,
    ),
}  # fmt: skip
UNLIT, LIT_PAGE, DIM = range(3)  # the pages of the picture of the light, from the bottom up
PAGE_LIGHT = 0.0, 1.0, DIM_PART, 0.0  # of the light in the table of drawings, what each has. The last fills the picture to a power of two (app)
DIM_EVERY, DARK_EVERY, DARK_WEST = 7, 3, 12.0  # brief, "Night": one module in seven dim, every third small window dark, the storey's west end dark
WINDOW_RUNS = (3, 1), (8, 2), (5, 1)  # panes along a block's window, lit and then dark: 80 percent lit, in runs of three to eight (brief)
WINDOW_PAGES = tuple(page for lit, dark in WINDOW_RUNS for page in (LIT_PAGE,) * lit + (UNLIT,) * dark)


def glass(look, part, spots, page):
    """A pane's look: its place on the glass picture. spots are the axis, s or t, that runs along the wall, the places on it of the piece's left and
    right edges, the higher one first where the wall mirrors it, and the heights of its lower and upper edge."""
    axis, (left, right), (foot, head) = spots
    across = lambda p: part.x + (p[axis] - left) / (right - left) * part.wide
    return look._replace(drawn=lambda p: (across(p) / GLASS_SHEET[0], page + (part.y + (p[2] - foot) / (head - foot) * part.high) / GLASS_SHEET[1]))


# ================================================================ sizes both share (brief: L unless marked)
GRID = 12.20, 15.85  # the first module line of a pier's walls, and a module's length
FOOT, BLOCK_FOOT = 4.70, 4.60  # where the walls end over the open storey
BLOCK_V = -49.4, 98.6
STEP_U, COPING_U, STORE_U, OUTER_U = 126.1, 127.1, 136.9, 164.7  # step wall, its coping's inner edge, the glass storey, the outer wall
STORE = (136.9, 163.3), (-48.1, 97.2)
EAVE = (135.5, 164.7), BLOCK_V
EAVE_FOOT, EAVE_TOP, EAVE_RISE = 28.10, 28.65, 0.04  # it climbs less steeply than an aircraft at h 60 looks down: the far eaves would show
MAIN_ROOF = (0.0, 28.65), (1.7, 29.00), (14.6, 29.30)  # its section inward: the coping climbs, then a hip (brief, roof 1)
COPING = 25.95, 25.91  # outer and inner edge
STEP_ROOF = 24.45, 0.02, (1.6, 24.80)  # its height behind the gutter and its climb a metre; the gutter's width and its height at the coping
STEP_RAMP = (0.0, 25.20), (6.0, 24.42)  # its section inward from the east wall's top
LEDGE = (0.0, 25.20), (1.6, 25.168)
EAST_LEDGE = (138.6, 164.7), 99.5, 19.80, 0.02  # u, the lower storey's wall, its top, its fall inward
FAN_CENTRE_U, FAN_RADIUS, FAN_END_V = 50.0, 126.0, 48.5
FAN_PIECES = 22
FAN_RIM = WEST_RIM = (0.0, 19.90), (0.6, 19.90), (0.6, 19.80), (7.743, 19.30)  # west: 19.80 in the scan; level with the fan's it has no step
FAN_ROOF = 19.30
FAN_LIGHT = (122.2, 124.3), (0.0, 1.0, 47.0), 19.93  # radii; v of white end and glass; top, 0.02 under the upper glass
STEP_LIGHTS = (127.7, 129.8), 8.0, (-30.2, -5.9, 18.5, 30.5, 54.9, 79.4), 0.5  # u, length, middles, height over the roof
CURB = 0.15  # width of the white curb round a skylight (S)
MAIN_PLANT = ((144.0, 150.0), (35.7, 52.0), 31.95), ((144.8, 150.6), (83.9, 89.9), 31.95)
SCREEN = 31.50, (  # its top, and the outlines of its walls, 0.6 m thick
    ((143.0, -22.3), (143.0, -44.5), (155.8, -44.5), (155.8, -34.0), (155.2, -34.0), (155.2, -43.9), (143.6, -43.9), (143.6, -22.3)),
    ((151.2, -34.0), (151.8, -34.0), (151.8, -22.3), (151.2, -22.3)),
)
PLANT_FOOT, PLANT_FALL, FOOT_LEAN = 28.80, 0.05, 0.3
OVAL_PIECES, END_PIECES = 26, 10
OVAL_BAND, END_PANEL, OVAL_LOUVRE = 0.45, 8.3, (3.1, 18.0, 20.5)  # M; the louvre's length, foot and head
LOUVRE_POSTS = 1.0, 0.12  # M, April 2018: a pale upright every so many metres of A's louvred end panels; its width (F)
HOOD = 1.9, 10.45, 9.95  # its depth, its height at the wall and outside
UPPER_BACK = 0.65  # how far the higher part of A's bridge boxes stands back on three sides
BOX_FALL = 0.03  # a metre toward the pier (brief, roof 11)
DOORS = (4.0, 9.5), 1.8, (5.4, 8.0)  # F: from the side nearer the root; width; foot and head
CREST = 0.05  # how far flush tops climb to their middle (brief, roof 8)
G_FALL = 0.07  # a metre: what aircraft at h 60 and 1 km do not see through a wall (brief)
G_DECK = 18.38  # where that fall ends on G's pier; 18.45 in the brief, with which the roof at the dark box's foot showed over the rim as a mark (D)

GLASS_DEEP, WINDOW_DEEP, HEAD_FALL = 0.15, 0.10, 0.02
SILL_DIP = 0.5  # how far a sill falls toward its glass, a metre: more than the cab looks down on the long walls, or the sun on it draws dots (D)
BAY_EDGE, WINDOW_HALF = 0.75, 4.55
BAND_H, WIDE_PIER = (9.20, 12.45), (0.68, 15.36)  # the grey band; the wide pier's half width and its foot
COVER_GAP = 0.15, 0.80  # glass keeps this far over a roof before it and beyond its end, and ends this far before that end (S)

UNDER_DEEP, END_DEEP, UNDER_RISE = 4.7, 5.0, 0.10  # S
COLUMN, BLOCK_COLUMN, COLUMN_BEHIND, COLUMN_EVERY, COLUMN_LEAN = 1.2, 1.0, 0.35, 12.0, 0.40  # L, M; F under the block; the lean is its head's
COLUMN_SIDES = 12  # the piers' columns are round (M, both photos); those under the blocks, which no photo shows near by, are square
LINK_LINES = (31.4, 59.0), ((8.25, 8.40), (12.80, 12.95))  # L: t from and to, v 58 to 97, and the heights of two ledges
FLOOR_FROM, FLOOR_PIECE = COLUMN_BEHIND + COLUMN / 2, 20.0  # from the columns' middle: farther out it cut their feet off (D)


# ================================================================ the two tables
class Oval(NamedTuple):
    ends: tuple
    middle: float
    radius: float
    wide: tuple  # half width in the middle, toward +t and toward -t


class House(NamedTuple):
    s: tuple
    t: tuple
    top: float
    look: Look = PANEL
    foot: float = 17.5  # how far down it stands in the roof
    own_walls: bool = False  # whether it stands on the pier's own wall and so belongs to the plan


class Bridge(NamedTuple):
    """A bridge box: from and to along the pier, how far out it reaches, its top, the top of the higher part on A's, which stands back from its edges,
    where a hood stands at the wall, from and to, and its end at the wall where that differs."""

    start: float
    end: float
    out: float
    top: float
    upper: float = 0.0
    hood: tuple = ()
    wall_end: float = 0.0


class Modules(NamedTuple):
    """Which module of one wall is what: bays as first, last and those with the grey band; high strips; windows."""

    bays: tuple
    strips: tuple = ()
    low: tuple = ()
    high: tuple = ()
    bars: str = "barred"  # which of the drawings its glass has
    teal: bool = True  # whether the first and the last module of a bay have a teal row
    shut: tuple = ()  # windows with a closed teal panel behind the glass


class Glazing(NamedTuple):
    """How a window of the block is divided: its drawing, its number of panes, and where along WINDOW_PAGES its first one begins."""

    drawing: str
    panes: int
    first: int = 0

    def page(self, number):
        return WINDOW_PAGES[(self.first + number) % len(WINDOW_PAGES)]


class Pane(NamedTuple):
    """An opening of the block: on which wall ("u" or "v" and the place), from and to along it, foot and head, look and depth."""

    wall: tuple
    reach: tuple
    heights: tuple
    kind: object  # the look of a closed panel, or a Glazing
    deep: float = WINDOW_DEEP


class Area(NamedTuple):
    """Everything in which the two models differ."""

    key: str
    side: int  # 1 where +Y is +t, -1 where it is -t
    ground: float  # h of the ground the app draws at the origin (D)
    entry: dict
    walls: tuple  # t of the airfield wall and of the other
    root: float  # s where the other wall begins
    end: tuple  # s of the outer end at its corners and in its middle
    pier_roof: object  # its facets, a function of this table
    rim: float
    ovals: tuple
    oval_roof: tuple  # section inward from the rim
    houses: tuple
    bridges: dict  # by side, 1 or -1
    annex: tuple
    modules: dict
    windows: tuple
    end_glass: tuple  # t from and to, foot and head, sunk or not; those of the lower end piece come second
    west: float  # v of the lower west wall
    west_from: float  # u where it begins
    floor: tuple  # h at its front edge and at the back wall
    eyes: tuple  # the cab with flattening on and off
    checks: dict
    extent: tuple
    rims: tuple
    roofs: tuple
    main_plant: tuple = ()
    end_piece: tuple = ()  # corners, middle, half width, section inward
    overhang: tuple = ()  # the step wall over the terminal's roof: u, v, height
    strip: tuple = ()  # over the gap beside the terminal: u, v, heights at both edges
    link: tuple = ()  # u, v, section inward
    joint: tuple = ()  # outlines, tops and dark windows (JOINT_WINDOWS) of the pieces that reach the interim walkway
    closed_store: tuple = ()  # panes of the glass storey, on the terminal's side, that are a closed panel: the first, and the first after them
    round_ovals: bool = False  # ellipses instead of arcs: a known fault
    main_roof: tuple = MAIN_ROOF
    shine: float = SHINE_LEFT  # what a bar keeps of the glass's reflection
    turned: bool = True  # whether the mirrored model's faces are turned round
    glow: dict = WALL_GLOW  # paints that glow evenly at night
    teal_light: dict = TEAL_LIGHT
    paged: bool = True  # whether the file is told that the picture of the light has pages


UPPER_WINDOW = 19.95, 22.80
# The step wall's twelve are closed panels. Scan, A: 14 to 26 returns in each, 0 to 2 on the wall between two; a pane sends almost none.
STEP_WINDOWS = tuple(Pane(("u", STEP_U), (91.2 - 12.2 * k - 4.55, 91.2 - 12.2 * k + 4.55), (21.60, 23.10), STEP_PANEL) for k in range(12))
BLOCK_WINDOWS = (
    *STEP_WINDOWS,
    Pane(("v", 99.5), (139.4, 163.4), (8.20, 16.70), Glazing("lower", 8)),
    Pane(("v", 98.6), (141.9, 163.1), UPPER_WINDOW, Glazing("upper", 7, 4)),
    Pane(("v", 98.6), (129.5, 135.7), UPPER_WINDOW, EAST_TAN, 0.0),
    Pane(("v", 98.6), (127.5, 128.1), (5.00, 24.60), DARK, 0.0),
    Pane(("v", -49.4), (141.9, 163.1), UPPER_WINDOW, Glazing("upper", 7, 4)),
    Pane(("v", -49.4), (129.7, 135.8), UPPER_WINDOW, TAN, 0.0),
    Pane(("v", -49.4), (127.6, 128.1), (UPPER_WINDOW[0], 24.60), DARK, 0.0),  # below, the lower storey stands before it
    Pane(("u", OUTER_U), (-46.0, 96.0), UPPER_WINDOW, Glazing("upper", 47)),
)
WALKWAY_JOINT = True  # the pieces go when the interim walkway goes (brief)
# F, September 2025, within 0.7 m: the way each wall faces, then from and to (along t on the cut corner, along s on the airfield face), foot and head
JOINT_WINDOWS = ((-0.7, 0.7), (30.35, 31.85, 13.4, 15.5)), ((0.0, 1.0), (-40.2, -36.6, 14.1, 16.0))


def side_dates(key, lat, lon, bearing, way):
    """A model's entry in the manifest (brief, "What the app draws today")."""
    place = {"lat": lat, "lon": lon, "height": 0, "rotation": bearing}
    return {"id": key, "modelFile": key + ".glb", "scale": 1, "position": place, "replaces": [way]}


def gable(area):
    """A's pier: flush at both rims and climbing evenly to its middle (brief, roof 4)."""
    (high, low), crest = area.walls, 18.95
    rim, reach = area.rim, (-60.0, 310.0)
    return [
        Facet(rectangle(reach, (0.0, high)), sloping(crest, t=(0.0, (rim - crest) / high)), ROOF),
        Facet(rectangle(reach, (low, 0.0)), sloping(crest, t=(0.0, (rim - crest) / low)), ROOF),
        Facet(rectangle(reach, (-40.0, low)), sloping(rim), ROOF),
    ]


def hollow(area):
    """G's pier: a rim, a long fall behind it for the eyes of aircraft, and then on to a gutter along t -7 (brief, roof 6)."""
    (high, low), rim = area.walls, area.rim
    knee, gutter = 0.6 + (rim - 0.1 - G_DECK) / G_FALL, (-7.0, 18.36)
    section = (0.0, rim), (0.4, rim - 0.04), (0.6, rim - 0.1), (knee, G_DECK)
    line = end_arc(area.end, low, high).points
    edge = lambda a, b: Edge(a, b, section)
    groups = [[edge((area.end[0], high), (-60.0, high))], *([edge(a, b)] for a, b in pairwise(line))]
    groups += [[edge((area.root, low), (area.end[0], low)), edge((area.root, ROOT_T), (area.root, low))]]
    groups += [[edge((-60.0, ROOT_T), (area.root, ROOT_T))]]
    deck = [(high - knee, 1), (low + knee, -1)]
    fall = lambda t: (G_DECK - gutter[1]) / (t - gutter[0])
    reach = (-60.0, area.end[1])
    planes = [Facet(rectangle(reach, tuple(sorted((t, gutter[0])))), sloping(G_DECK, t=(t, fall(t))), ROOF) for t, _ in deck]
    behind_end = [Facet(ring, plane, ROOF) for ring, plane in ends_of_deck(line, knee, planes)]
    beyond = Facet(rectangle(reach, (-40, low + knee)), sloping(G_DECK), ROOF)
    return [*falling(groups, (PLAIN_PANEL, PLAIN_PANEL, ROOF)), *behind_end, *planes, beyond]


def ends_of_deck(line, knee, planes):
    """Where the fall behind a rounded end runs on into a deck that lies lower: each piece as far as it stands over the deck's planes."""
    slope = 0.019
    faces = []
    for a, b in pairwise(line):
        inward, start = inward_of(a, b)
        faces.append(np.array([G_DECK + slope * (knee + start), *(-slope * inward)]))
    found = []
    for k, face in enumerate(faces):
        inward, start = inward_of(*line[k : k + 2])
        ring = clipped(rectangle((280.0, 345.0), (-20.0, 20.0)), inward, start + knee)
        for other in [*faces[:k], *faces[k + 1 :], *(p.plane for p in planes)]:
            ring = clipped(ring, (face - other)[1:], -(face - other)[0])
        if len(ring) > 2:
            found.append((ring, face))
    return found


ROOT_T = -33.0  # the root's plain wall runs along here to the fan (L)
A_CAB, G_CAB = (-389.6, 280.2), (-548.7, 121.1)
AREA_A = Area(
    key="boarding-area-a", side=1, ground=0.44,
    entry=side_dates("boarding-area-a", 37.6139561, -122.3886471, 207.8, "way/25373323"),
    walls=(19.20, -19.37), root=15.9, end=(297.3, 301.0), pier_roof=gable, rim=18.80,
    ovals=(Oval((34.45, 89.20), 61.8, 73.0, (12.68, 12.77)), Oval((121.70, 172.35), 147.0, 62.2, (12.64, 12.79)),
           Oval((204.95, 259.45), 232.3, 72.1, (12.65, 12.79))),
    oval_roof=((0.0, 24.60), (7.0, 24.70)),
    houses=(House((253.0, 262.5), (-4.8, 4.8), 31.80, RIB), House((11.2, 29.0), (-19.37, -6.5), 25.95, own_walls=True),
            House((11.2, 34.5), (-6.5, 3.5), 24.05, own_walls=True),
            House((120.2, 130.0), (13.5, 16.8), 20.35), House((250.2, 265.8), (13.2, 16.8), 20.15), House((253.5, 257.0), (-17.0, -11.2), 19.90)),
    bridges={1: (Bridge(-19.45, -3.45, 28.50, 9.15, 10.75), Bridge(59.65, 75.80, 28.50, 9.15, 10.75), Bridge(138.95, 155.05, 28.50, 9.15, 10.75),
                 Bridge(218.30, 234.30, 28.50, 9.15, 10.75), Bridge(281.60, 297.70, 28.50, 9.50, 10.75)),
             -1: (Bridge(91.50, 107.50, 28.50, 9.15, 10.75), Bridge(138.95, 155.15, 28.50, 9.15, 10.75), Bridge(218.20, 234.30, 28.50, 9.15, 10.75),
                  Bridge(281.60, 297.70, 28.50, 9.50, 10.75))},
    annex=(((15.9, 27.9), 28.3, 9.30, 10.30), ((27.9, 44.5), 28.7, 10.15, 10.15), ((44.5, 64.6), 28.7, 6.10, 6.10)),
    modules={1: Modules(((-1, 2, (0, 1)), (9, 12, (10, 11))), ((14, 16),), (5, 6, 7, 14, 15, 16), (3,)),
             -1: Modules(((1, 4, (2, 3)), (9, 12, (10, 11))), ((14, 16),), (6, 7, 14, 15, 16), shut=(6, 7))},
    windows=(*BLOCK_WINDOWS, Pane(("v", -55.5), (129.7, 160.0), (7.90, 16.70), Glazing("lower", 10))),
    end_glass=((((-11.4, 15.2), BAY_H, True), ((-11.4, 15.2), STRIP_FOOT, False)), ()),
    west=-55.5, west_from=126.1, floor=(0.65, 0.80), eyes=((*A_CAB, 63.45), (*A_CAB, 63.63)),
    checks={"oval": (37.6134101, -122.3888461, 24.3), "dark box": (37.6119021, -122.3900081, 31.4),
            "bridge box": (37.6139281, -122.3883001, 8.0, 8.0)},
    extent=((-112.0, -82.2), (301.0, 59.5, 32.90)),
    rims=((100.0, "walls", 18.80), (0.0, "ovals", 24.60)),
    roofs=((105.0, 0.0, 18.95), (147.0, 0.0, 24.70)),
    main_plant=(((151.0, 157.0), (38.5, 50.0), 32.90),),
    strip=((125.05, 126.1), (-55.5, 73.95), (20.22, 20.30)),  # 125.02 in the brief: this model's zero is rounded, by 0.03 m toward the terminal
    link=((164.7, 172.2), (40.0, 97.64), ((0.0, 18.90), (3.75, 18.95))),
    closed_store=(32, 36),  # M, September 2025: v 48.8 to 60.9, within 1 m; no photo shows that side of G
)  # fmt: skip
AREA_G = Area(
    key="boarding-area-g", side=-1, ground=0.09,
    entry=side_dates("boarding-area-g", 37.6172231, -122.3899181, 297.8, "way/25373322"),
    walls=(19.15, -19.38), root=14.4, end=(337.6, 340.6), pier_roof=hollow, rim=19.05,
    ovals=(Oval((0.60, 55.50), 28.0, 61.3, (13.35, 13.52)), Oval((127.50, 182.25), 154.9, 61.7, (13.35, 13.49)),
           Oval((254.15, 309.05), 281.6, 61.4, (13.36, 13.49))),
    oval_roof=((0.0, 24.10), (0.4, 24.06), (0.6, 24.00), (7.1, 23.60)),
    houses=(House((306.9, 316.2), (-4.6, 4.6), 31.00, RIB), House((25.6, 34.2), (-13.1, -6.6), 24.90, PANEL, 23.0),
            House((289.0, 294.0), (7.8, 12.0), 24.90, PANEL, 23.0),
            House((331.0, 339.5), (-2.2, 2.2), 20.90), House((61.5, 68.2), (-13.2, -9.5), 19.75), House((88.8, 93.5), (-15.2, -8.8), 19.90),
            House((211.2, 221.8), (-14.5, -11.2), 19.35)),
    bridges={1: (Bridge(-31.70, -19.40, 32.0, 12.35), Bridge(43.60, 59.85, 28.20, 9.50, hood=(46.2, 53.4)),
                 Bridge(107.15, 123.30, 28.20, 9.50, hood=(113.7, 120.7)), Bridge(186.40, 202.50, 28.20, 9.50, hood=(188.9, 195.9)),
                 Bridge(233.95, 250.10, 28.20, 9.50, hood=(240.3, 247.5)), Bridge(313.20, 330.0, 28.20, 9.50, hood=(315.9, 329.1), wall_end=333.0)),
             -1: (Bridge(91.30, 107.45, 28.25, 9.50, hood=(97.4, 105.0)), Bridge(170.55, 186.70, 28.25, 9.50, hood=(173.1, 180.2)),
                  Bridge(234.00, 250.10, 28.25, 9.50, hood=(240.5, 247.5)), Bridge(313.20, 330.0, 28.25, 9.50, hood=(315.9, 329.1), wall_end=333.0))},
    annex=(),
    modules={1: Modules(((-2, 1, ()), (7, 10, ()), (15, 18, ())), (), (5, 12, 13), (6, 11), "clear", shut=(11, 12, 13)),  # M, September 2025
             -1: Modules(((6, 9, ()), (15, 18, ())), (), (2, 3, 4, 12), (4, 10, 12), teal=False)},  # M, April 2018: no teal row, all level bars
    windows=(*BLOCK_WINDOWS, Pane(("v", -62.2), (138.8, 157.8), (7.90, 16.70), Glazing("lower", 6)),
             Pane(("u", OUTER_U), (57.5, 96.5), (8.20, 16.70), Glazing("lower", 13)),
             Pane(("fan", 0), (-29.4, -24.4), (7.90, 16.90), Glazing("lower", 4))),
    end_glass=((((-15.2, 15.2), (13.2, 16.9), True),), (((-15.2, 15.2), (6.35, 11.90), True),)),
    west=-62.2, west_from=127.55, floor=(0.85, 1.00), eyes=((*G_CAB, 63.45), (*G_CAB, 63.21)),
    checks={"oval": (37.6174471, -122.3901281, 23.8), "dark box": (37.6185321, -122.3930391, 30.6),
            "bridge box": (37.6173711, -122.3894941, 8.0, 6.15)},
    extent=((-112.0, -85.2), (348.9, 55.5, 31.95)),
    rims=((100.0, "walls", 19.05), (0.0, "ovals", 24.10)),
    roofs=((100.0, -7.0, 18.36), (155.0, 0.0, 23.60)),
    end_piece=((345.9, 348.9), 19.3, ((0.0, 12.90), (0.6, 12.90), (0.6, 12.80), (0.6 + 0.6 / G_FALL, 12.20))),
    overhang=((126.1, 127.55), (-49.4, 74.05), 19.20),
    joint=((((-53.0, 19.15), (-36.1, 19.15), (-36.1, 36.4), (-45.6, 36.4), (-45.6, 32.0), (-53.0, 24.4)), 18.25, JOINT_WINDOWS),
           (((-45.7, 36.4), (-36.2, 36.4), (-36.2, 45.0), (-45.7, 45.0)), 13.60, ())) if WALKWAY_JOINT else (),
)  # fmt: skip
JOINT_FOOT = 5.0
AREAS = AREA_A, AREA_G

UP, DOWN = (0, 0, 1), (0, 0, -1)
PLACES, NEAR = 4, 1.2e-4  # corners are kept to 0.1 mm; a corner this near to an edge lies on it
MERGED = 1e-3  # places in the plan this near to each other, or to a line, become one: no triangle is thinner
SLIVER = 2e-4  # a triangle no higher than this over its longest side has its corners in one line, but for rounding
LOW_STEP = 0.36  # a step between two roofs no higher than this has the upper roof's covering, not a wall's
SAME = 0.004  # heights this near to each other at one corner are one height


# ================================================================ closed shapes of flat faces
class Shell:
    """One closed shape made of flat faces. Faces need not share all their corners: every edge is given those that lie on it."""

    def __init__(self, name, area):
        self.name, self.area, self.faces = name, area, []

    def add(self, corners, what, out):
        """out is a rough outward direction."""
        rings, out = [np.round(np.asarray(corners, float), PLACES)], np.asarray(out, float)
        if abs(out[2]) < 0.3 and what.material != "dark_gap":  # rows for the darkening at the ground
            for over in GROUND_ROWS:
                rings = [part for ring in rings for part in self._cut(ring, [p[2] - self.area.ground - over for p in ring])]
        self.faces += [(ring, what, out) for ring in rings]

    @staticmethod
    def _cut(ring, off):
        """The parts of a face on both sides of a line. off is how far each of its corners lies beyond it."""
        if min(off) > -1e-3 or max(off) < 1e-3:
            return [ring]
        parts = []
        for side in (-1, 1):
            kept = []
            for a, b, da, db in zip(ring, [*ring[1:], ring[0]], off, [*off[1:], off[0]]):
                if da * side >= 0:
                    kept.append(a)
                if da * db < 0:
                    kept.append(np.round(a + (b - a) * da / (da - db), PLACES))
            parts.append(kept)
        return parts

    @staticmethod
    def _noded(ring, nodes):
        found = []
        low, high = np.min(ring, axis=0) - 1e-3, np.max(ring, axis=0) + 1e-3
        nodes = nodes[((nodes >= low) & (nodes <= high)).all(1)]
        for a, b in zip(ring, [*ring[1:], ring[0]]):
            long = np.linalg.norm(b - a)
            if long < 1e-6:
                continue
            way = (b - a) / long
            along = (nodes - a) @ way
            on = np.flatnonzero((along > NEAR) & (along < long - NEAR))
            on = on[np.linalg.norm(nodes[on] - a - np.outer(along[on], way), axis=1) < NEAR]
            found += [a, *(nodes[i] for i in on[np.argsort(along[on])])]
        return found

    def _filled(self, ring, out):
        """The triangles of a face with all its corners."""
        if len(ring) == 3:
            return [ring]
        flat = [i for i in range(3) if i != int(np.argmax(np.abs(out)))]
        edges = [(i, (i + 1) % len(ring)) for i in range(len(ring))]
        _, _, faces, came, *_ = delaunay_2d_cdt([tuple(p[flat]) for p in ring], edges, [], 1, 1e-7)
        if any(not came[i] for face in faces for i in face):
            raise ValueError(f"{self.name}: a face crosses itself: {np.round(ring, 2).tolist()}")
        return [[ring[came[i][0]] for i in face] for face in faces]

    def solid(self):
        """The shape in the model's own numbers. This is the one place where a point is mirrored and a face turned round for it."""
        made, area = Solid(self.name), self.area
        side, turns = np.array([1, area.side, 1]), area.side < 0 and area.turned
        nodes = np.unique(np.concatenate([ring for ring, *_ in self.faces]), axis=0)
        for ring, what, out in self.faces:
            kept = self._filled(self._noded(ring, nodes), out)
            if not kept:
                raise ValueError(f"{self.name}: a face without width: {np.round(ring, 4).tolist()}")
            # All triangles come wound one way. The largest one tells which way that is, and the face's normal: a sliver's own is noise.
            flat = max((np.cross(b - a, c - a) for a, b, c in kept), key=np.linalg.norm)
            inward, flat = flat @ out < 0, normalised(flat * np.sign(flat @ out))
            upright = abs(out[2]) < 0.3
            if what.material not in PLAIN and not what.drawn:
                raise ValueError(f"{self.name}: a face of {what.material} without a place on its picture at {np.round(ring[0], 2).tolist()}")
            if np.max(what.tone) > 1:
                raise ValueError(f"{self.name}: a tone of {what.tone} on {what.material}: the file cuts a vertex colour at 1")
            for corner in kept:
                corner = corner[::-1] if inward != turns else corner
                tones = [np.multiply(what.tone, ground_shade(p[2] - area.ground) if upright else 1.0) for p in corner]
                normals = [(self._round(what.bend, p) if what.bend and upright else flat) * side for p in corner]
                spots = [what.drawn(p) for p in corner] if what.drawn else None
                made.face([p * side - [0, 0, area.ground] for p in corner], what.material, spots, normals, tones)
        return made

    @staticmethod
    def _round(bend, p):
        return np.append(normalised(p[:2] - np.array(bend[:2])) * bend[2], 0.0)


class Cell(NamedTuple):
    """A part of a wall that looks different: from and to along the wall, foot and head. look None is the wall's own. A sunk one stands that far,
    along s and t, from the wall, and its sides are closed wherever the cell beside it is not sunk. sill is the look of its sill, if not the
    wall's."""

    start: float
    end: float
    foot: float
    head: float
    look: Look = None
    sunk: tuple = ()
    sill: Look = None


def axis_of(a, b):
    """The direction, s or t, in which the places along a wall are counted. At 45 degrees it is t."""
    return 0 if abs(b[0] - a[0]) > 1.01 * abs(b[1] - a[1]) + 1e-3 else 1


class Wall:
    """An upright wall between two points seen from above. heights are its feet and its heads at both ends; looks is its outward
    direction, the cells in it, of which the last one wins, and its own look."""

    def __init__(self, shell, ends, heights, looks):
        (low, high), (self.out, cells, self.base), self.shell = heights, looks, shell
        a, b = (np.asarray(p, float) for p in ends)
        self.axis = axis = axis_of(a, b)
        if a[axis] > b[axis]:
            a, b, low, high = b, a, low[::-1], high[::-1]
        self.a, self.b, self.span = a, b, (a[axis], b[axis])
        line = lambda pair: lambda x: float(np.interp(x, self.span, pair))
        meets = lambda c: c.start < self.span[1] + 2e-3 and c.end > self.span[0] - 2e-3 and c.foot < max(high) and c.head > min(low)
        self.cells = [c for c in cells if meets(c)]
        inner = {round(x, 5) for c in self.cells for x in (c.start, c.end) if self.span[0] + 1e-3 < x < self.span[1] - 1e-3}
        self.cuts = sorted({*self.span, *inner})
        self.rows = sorted({round(h, 5) for c in self.cells for h in (c.foot, c.head) if max(low) + 1e-3 < h < min(high) - 1e-3})
        self.levels = [line(low), *((lambda x, h=h: h) for h in self.rows), line(high)]

    def which(self, x, h):
        return max((k for k, c in enumerate(self.cells) if c.start < x < c.end and c.foot < h < c.head), default=-1)

    def sunk(self, x, h):
        k = self.which(x, h)
        return k >= 0 and bool(self.cells[k].sunk)

    def build(self):
        open_runs = {}
        for r, between_ in enumerate(pairwise(self.levels)):
            still = {}
            for run in self._runs(between_):
                still[run] = open_runs.pop(run, r)
            for run, start in open_runs.items():
                self._pane(run, start, r)
            open_runs = still
        for run, start in open_runs.items():
            self._pane(run, start, len(self.levels) - 1)

    def _runs(self, between_):
        """The stretches of one row that show one cell: from, to and the cell's number."""
        runs = []
        for x0, x1 in pairwise(self.cuts):
            middle = (x0 + x1) / 2
            k = self.which(middle, sum(height(middle) for height in between_) / 2)
            if runs and runs[-1][2] == k:
                runs[-1][1] = x1
            else:
                runs.append([x0, x1, k])
        return map(tuple, runs)

    def _at(self, x, h):
        return np.append(self.a + (self.b - self.a) * (x - self.span[0]) / (self.span[1] - self.span[0]), h)

    def _pane(self, run, first, last):
        x0, x1, k = run
        cell = self.cells[k] if k >= 0 else None
        if cell and cell.sunk:
            if first == 0 or last == len(self.levels) - 1:
                raise ValueError(f"{self.shell.name}: glass at {np.round(self._at(x0, cell.foot), 2).tolist()} does not fit into its wall")
            cuts = [x for x in self.cuts if x0 - 1e-6 < x < x1 + 1e-6]
            for (left, right), r in itertools.product(pairwise(cuts), range(first, last)):
                self._recess((left, right), self.rows[r - 1 : r + 1], cell)
            return
        foot, head = self.levels[first], self.levels[last]
        corners = [self._at(x0, foot(x0)), self._at(x1, foot(x1)), self._at(x1, head(x1)), self._at(x0, head(x0))]
        kept = [c for i, c in enumerate(corners) if math.dist(c, corners[i - 1]) > 1e-4]
        if len(kept) > 2:
            self.shell.add(kept, (cell and cell.look) or self.base, (*self.out[:2], 0.0))

    def _recess(self, across, up, cell):
        """One field of a sunk pane, and the sides that close it where the field beside it is not sunk. Its sill and its head fall inward."""
        middle, side = (sum(across) / 2, sum(up) / 2), 2e-3
        closed = {(axis, end): not self.sunk(*self._beside(middle, (across, up), axis, end, side)) for axis in (0, 1) for end in (0, 1)}
        dip = -SILL_DIP * float(np.linalg.norm(cell.sunk))
        lean = {0: dip * closed[1, 0], 1: -HEAD_FALL * closed[1, 1]}
        front = lambda i, j: self._at(across[i], up[j])
        back = lambda i, j: front(i, j) + [*cell.sunk, lean[j]]
        inward, sides = np.negative(normalised(cell.sunk)), self.base._replace(bend=())
        self.shell.add([back(0, 0), back(1, 0), back(1, 1), back(0, 1)], cell.look, (*inward, 0.0))
        along = np.append(normalised(self.b - self.a), 0.0)
        for i in (0, 1):
            if closed[0, i]:  # what closes it here may carry the sill of a field above: then its top follows that sill
                carries = self.sunk(self._beside(middle, (across, up), 0, i, side)[0], up[1] + side)
                top = front(i, 1) + [*cell.sunk, dip] if carries else back(i, 1)
                self.shell.add([front(i, 0), front(i, 1), top, back(i, 0)], sides, along * (1 - 2 * i))
        for j in (0, 1):
            if not closed[1, j]:
                continue
            look = sides if j else cell.sill or sides
            self.shell.add([front(0, j), front(1, j), back(1, j), back(0, j)], look, np.multiply(UP, 1 - 2 * j))
        for i in (0, 1):  # beside its head the pane may run on: close the thin wedge between the two
            beyond = self._beside(middle, (across, up), 0, i, side)
            if closed[1, 1] and not closed[0, i] and self.sunk(beyond[0], up[1] + side):
                self.shell.add([front(i, 1), back(i, 1), front(i, 1) + [*cell.sunk, 0.0]], sides, along * (2 * i - 1))

    @staticmethod
    def _beside(middle, field, axis, end, side):
        found = list(middle)
        found[axis] = field[axis][end] + side * (2 * end - 1)
        return found


def rectangle(s, t):
    return [(s[0], t[0]), (s[1], t[0]), (s[1], t[1]), (s[0], t[1])]


def of_block(u, v):
    """A rectangle of the block, in s and t."""
    return [pier(*p) for p in rectangle(u, v)]


def closed(points):
    """The edges round an outline."""
    return list(pairwise([*points, points[0]]))


def outward(a, b):
    """The way out of the edge from a to b of an anticlockwise outline."""
    return np.array([b[1] - a[1], a[0] - b[0], 0.0]) / math.dist(a, b)


def block(name, area, outline, heights, looks):
    """A closed block over an outline, anticlockwise. heights are its foot and its top, functions of s and t; looks are (sides, top, foot)."""
    shell, (sides, top, under) = Shell(name, area), looks
    base, lid = ([(*p, height(*p)) for p in outline] for height in heights)
    for (a, b), (d, c) in zip(closed(base), closed(lid)):
        shell.add([a, b, c, d], sides, outward(a, b))
    shell.add(lid, top, UP)
    shell.add(base, under, DOWN)
    return shell.solid()


# ================================================================ roofs as flat parts
class Facet(NamedTuple):
    """A flat part of a roof: its outline seen from above, its height as the three numbers of a plane, and its look."""

    outline: list
    plane: np.ndarray
    look: Look

    def height(self, points):
        return np.column_stack([np.ones(len(points)), points]) @ self.plane


class Edge(NamedTuple):
    """One side of an anticlockwise outline with a rim: from, to, and its section inward, distance and height."""

    a: tuple
    b: tuple
    section: tuple
    looks: tuple = ()  # one for each step of its section, if not those of its roof


def sloping(height, s=(0.0, 0.0), t=(0.0, 0.0)):
    """A plane that has this height at the first number of s and of t, and climbs by the second a metre."""
    return np.array([height - s[0] * s[1] - t[0] * t[1], s[1], t[1]])


def sloping_block(height, u=(0.0, 0.0), v=(0.0, 0.0)):
    """The same over the block's u and v."""
    first = height + (185.8 - u[0]) * u[1] - v[0] * v[1]
    return np.array([first, ROOT_HALF * (u[1] - v[1]), ROOT_HALF * (u[1] + v[1])])


def clipped(ring, way, start):
    """The part of a convex outline where way @ point is at least start."""
    ring = [np.asarray(p, float) for p in ring]
    off = [p @ np.asarray(way, float) - start for p in ring]
    kept = []
    for a, b, da, db in zip(ring, [*ring[1:], *ring[:1]], off, [*off[1:], *off[:1]]):
        if da >= 0:
            kept.append(a)
        if da * db < 0:
            kept.append(a + (b - a) * da / (da - db))
    return [p for i, p in enumerate(kept) if np.linalg.norm(p - kept[i - 1]) > 1e-6]


def inward_of(a, b):
    """The direction into an outline from its edge, and where that begins: inward @ point - start is the distance from the edge."""
    inward = -outward(a, b)[:2]
    return inward, float(inward @ np.asarray(a, float))


def falling(groups, looks):
    """The flat parts behind the rims of an outline: every place belongs to the side nearest to it, and has the height of that side's section.

    groups are the sides with a rim, each alone, or two together that meet in a hollow corner. looks has one for each step of the sections.
    """
    lines = [[(*inward_of(edge.a, edge.b), edge) for edge in group] for group in groups]
    corners = np.array([p for group in groups for edge in group for p in edge[:2]])
    square = rectangle(*zip(corners.min(0) - 1, corners.max(0) + 1))
    found = []
    for g, group in enumerate(lines):
        others = [line for k, line in enumerate(lines) if k != g]
        for (inward, start, edge), picks in itertools.product(group, itertools.product(*others)):
            ring = square
            for way, first, _ in group:  # in a hollow corner the farther of its two sides counts
                ring = clipped(ring, inward - way, start - first)
            for other, (way, first, _) in zip(others, picks):
                ring = clipped(ring, way - inward, first - start)
                for beside, begins, _ in other:
                    ring = clipped(ring, way - beside, first - begins)
            found += steps_of(ring, (inward, start), edge.section, edge.looks or looks)
    return found


def steps_of(ring, line, section, looks):
    """The parts of one side's piece of a roof, one for each step of its section."""
    (inward, start), found = line, []
    for k, ((near, high), (far, low)) in enumerate(pairwise(section)):
        if far - near < 1e-6:
            continue
        part = clipped(clipped(ring, inward, start + near), -inward, -start - far)
        if len(part) > 2:
            slope = (low - high) / (far - near)
            found.append(Facet([tuple(p) for p in part], np.array([high - slope * (start + near), *(slope * inward)]), looks[min(k, len(looks) - 1)]))
    return found


def rimmed(outline, section):
    """The sides of a convex outline, all with one section."""
    return [[Edge(a, b, section)] for a, b in closed(outline)]


class Arc(NamedTuple):
    points: list
    centre: tuple
    radius: float

    def bend(self, place_):
        """The roundness of a wall that lies on this arc, or none."""
        return (*self.centre, 1) if abs(math.dist(self.centre, place_[:2]) - self.radius) < 0.1 else ()


def end_arc(reach, low, high, pieces=END_PIECES):
    """The shallow curve of a pier's outer end from its corner at t low to the one at t high. reach is s at the corners and in the middle."""
    half, deep, middle = (high - low) / 2, reach[1] - reach[0], (high + low) / 2
    radius = (half**2 + deep**2) / (2 * deep)
    turn, centre = math.asin(half / radius), (reach[1] - radius, middle)
    points = [(centre[0] + radius * math.cos(a), middle + radius * math.sin(a)) for a in np.linspace(-turn, turn, pieces + 1)]
    return Arc([(reach[0], low), *points[1:-1], (reach[0], high)], centre, radius)


def fan_arc(area):
    """The fan's rim, from the west wall to its end beside the airfield wall."""
    first, last = (math.asin(v / FAN_RADIUS) for v in (area.west, FAN_END_V))
    at = lambda a: pier(FAN_CENTRE_U + FAN_RADIUS * math.cos(a), FAN_RADIUS * math.sin(a))
    return Arc([at(a) for a in np.linspace(first, last, FAN_PIECES + 1)], pier(FAN_CENTRE_U, 0.0), FAN_RADIUS)


# ================================================================ the plan: all roofs side by side
class Mass(NamedTuple):
    """One roof. Its flat parts may reach beyond its outline; the first over a place counts. walls(out, middle) is the look of its walls,
    cells(out, ends) what stands in them, tile(out) the place of a wall's points on its picture. One without a lid is closed by the caller."""

    name: str
    outline: list
    facets: list
    walls: object = lambda *_: PANEL
    cells: object = lambda *_: ()
    tile: object = pier_tile
    lid: bool = True


class Zone(NamedTuple):
    """A part of the building that is open below, up to its soffit, which rises from the outer walls' foot inward."""

    outline: list
    line: np.ndarray  # the outer walls' foot
    height: float
    deep: float
    soffit: Look
    back: Look

    def level(self, place_):
        """The soffit's height."""
        a, b = self.line[:-1], self.line[1:]
        part = np.clip(((place_ - a) * (b - a)).sum(1) / ((b - a) ** 2).sum(1), 0, 1)
        far = np.linalg.norm(a + part[:, None] * (b - a) - place_, axis=1).min()
        return self.height + UNDER_RISE * min(1.0, round(far / self.deep, 3))


def within(points, outline):
    """Which of many places lie inside an outline."""
    ring = np.asarray(outline, float)
    return between(points, ring, np.roll(ring, -1, axis=0))


def between(points, a, b):
    """Which of many places lie inside the edges from each a to its b, in any order."""
    points = np.asarray(points, float)
    x, y = points[:, :1], points[:, 1:2]
    crosses = (a[:, 1] > y) != (b[:, 1] > y)
    with np.errstate(divide="ignore", invalid="ignore"):
        left = x < a[:, 0] + (y - a[:, 1]) * (b[:, 0] - a[:, 0]) / (b[:, 1] - a[:, 1])
    return (crosses & left).sum(1) % 2 == 1


def crossings(line, a, b):
    """How far along a line, 0 to 1, it crosses each of the edges from a to b."""
    p, d, e = np.asarray(line[0], float), np.subtract(line[1], line[0]), b - a
    turn = d[0] * e[:, 1] - d[1] * e[:, 0]
    with np.errstate(divide="ignore", invalid="ignore"):
        along = ((a - p)[:, 0] * e[:, 1] - (a - p)[:, 1] * e[:, 0]) / turn
        across = ((a - p)[:, 0] * d[1] - (a - p)[:, 1] * d[0]) / turn
    return along[(np.abs(turn) > 1e-9) & (along > 0) & (along < 1) & (across > -1e-6) & (across < 1 + 1e-6)]


def seen_lines(part, before):
    """The lines of one roof as far as they lie in its own outline and under none of the roofs that count before it."""
    rings = [np.asarray(m.outline, float) for m in (part, *before)]
    a, b = np.concatenate(rings), np.concatenate([np.roll(ring, -1, axis=0) for ring in rings])
    found = {}
    for line in [line for f in part.facets for line in closed(f.outline)] + closed(part.outline):
        found[tuple(sorted(tuple(np.round(p, 5)) for p in line))] = line
    own = {tuple(sorted(tuple(np.round(p, 5)) for p in line)) for line in closed(part.outline)}
    kept = []
    for key, line in found.items():
        cuts = np.unique(np.round([0.0, *crossings(line, a, b), 1.0], 9))
        p, d = np.asarray(line[0], float), np.subtract(line[1], line[0])
        long = np.linalg.norm(d)
        for low, high in pairwise(cuts):
            middle = [p + d * (low + high) / 2]
            if (high - low) * long < 2 * MERGED or not (key in own or within(middle, rings[0])[0]) or any(within(middle, r)[0] for r in rings[1:]):
                continue
            kept.append((tuple(p + d * low), tuple(p + d * high)))
    return kept


def triangles(lines, spots=()):
    """Cuts the plan into triangles along lines and through spots: the places, rounded, and three of their numbers for each triangle."""
    points, edges = [*(tuple(p) for line in lines for p in line), *spots], [(2 * i, 2 * i + 1) for i in range(len(lines))]
    for merged in (MERGED, *(4 * NEAR,) * 6):  # rounding can turn a thin triangle over: then the rounded places are cut anew
        found, cut, faces, _, came, _ = delaunay_2d_cdt(points, edges, [], 0, merged)
        points, faces = [tuple(np.round(tuple(p), PLACES)) for p in found], np.array(faces)
        edges = [tuple(edge) for edge, origin in zip(cut, came) if origin]
        a, b, c = (np.array(points)[faces[:, i]] for i in range(3))
        longest = np.max([np.linalg.norm(p - q, axis=1) for p, q in ((a, b), (b, c), (c, a))], axis=0)
        high = ((b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])) / np.maximum(longest, SLIVER)
        if (high > SLIVER).all():
            return np.array(points), faces
    if (high > -SLIVER).all():  # what is left are places in one line at the plan's outer edge; inside it they would leave an open edge
        return np.array(points), faces[high > SLIVER]
    raise ValueError(f"rounding turned a triangle over at {np.mean([a, b, c], axis=0)[high <= SLIVER][:5].round(3).tolist()}")


class Plan:
    """Roofs as one closed shape, down to the skirt but for the open storeys. Of two roofs over one place the first in the list counts."""

    def __init__(self, name, area, parts, zones):
        self.shell, self.area, self.parts, self.zones = Shell(name, area), area, parts, zones
        lines = [line for k, part in enumerate(parts) for line in seen_lines(part, parts[:k])]
        self._divide(lines, [])
        edge = np.array(self._outline())
        a, b = self.points[edge[:, 0]], self.points[edge[:, 1]]
        rings = [line for zone in zones for line in closed(zone.outline)]
        spots = [np.add(line[0], t * np.subtract(line[1], line[0])) for line in rings for t in crossings(line, a, b)]
        spots += [np.array(line[0]) for line in rings if self._on_outline(np.array(line[0]), a, b)]
        fresh = [tuple(p) for p in spots if np.linalg.norm(self.points - p, axis=1).min() > 2 * MERGED]
        if fresh:  # so that the foot of a wall can change where an open storey ends
            self._divide(lines, fresh)

    @staticmethod
    def _on_outline(spot, a, b):
        """Whether a place lies on one of the edges from a to b."""
        part = np.clip(((spot - a) * (b - a)).sum(1) / ((b - a) ** 2).sum(1), 0, 1)
        return np.linalg.norm(a + part[:, None] * (b - a) - spot, axis=1).min() < MERGED

    def _divide(self, lines, spots):
        """Cuts the plan into triangles along the lines and through the spots."""
        self.points, faces = triangles(lines, spots)
        centres = self.points[faces].mean(1)
        self.owner = self._owners(centres, [part.outline for part in self.parts])
        kept = np.flatnonzero(self.owner >= 0)
        self.faces, self.owner, self.centres = faces[kept], self.owner[kept], centres[kept]
        self.tops = self._heights()
        self.sides = {(face[i], face[(i + 1) % 3]): k for k, face in enumerate(self.faces) for i in range(3)}

    def _outline(self):
        return [pair for pair in self.sides if pair[::-1] not in self.sides]

    @staticmethod
    def _owners(centres, outlines):
        """The number of the first outline round each place, or -1."""
        found = np.full(len(centres), -1)
        for k in range(len(outlines) - 1, -1, -1):
            found[within(centres, outlines[k])] = k
        return found

    def _heights(self):
        """The top of each triangle's corners; also notes the look of each."""
        tops, self.looks = np.empty((len(self.faces), 3)), [None] * len(self.faces)
        for m, part in enumerate(self.parts):
            mine = np.flatnonzero(self.owner == m)
            if not len(mine):
                raise ValueError(f"{part.name}: nothing of it shows")
            which = self._owners(self.centres[mine], [f.outline for f in part.facets])
            if (which < 0).any():
                raise ValueError(f"{part.name}: no roof at {self.centres[mine][which < 0][:3].round(2).tolist()}")
            for f in np.unique(which):
                faces = mine[which == f]
                tops[faces] = part.facets[f].height(self.points[self.faces[faces]].reshape(-1, 2)).reshape(-1, 3)
                for k in faces:
                    self.looks[k] = part.facets[f].look
        at = defaultdict(list)
        for k, i in np.ndindex(tops.shape):
            at[self.faces[k, i]].append((k, i))
        for corners in at.values():
            self._level(tops, tuple(np.array(corners).T))
        return tops

    @staticmethod
    def _level(tops, corners):
        """Makes heights that meet in one corner of the plan, and differ by rounding only, one height."""
        found = tops[corners]
        order = np.argsort(found)
        steps = np.concatenate([[0], np.cumsum(np.diff(found[order]) > SAME)])
        for step in range(steps[-1] + 1):
            group = order[steps == step]
            found[group] = round(float(found[group].mean()), PLACES)
        tops[corners] = found

    def _lid(self, k, pair=None):
        """The top corners of a triangle, or of the edge between two of its corners."""
        face = list(self.faces[k])
        return [(*self.points[i], self.tops[k, face.index(i)]) for i in (pair or face)]

    def solid(self):
        for k, face in enumerate(self.faces):
            if self.parts[self.owner[k]].lid:
                self.shell.add(self._lid(k), self.looks[k], UP)
            for pair in pairwise([*face, face[0]]):
                self._wall(k, pair, self.sides.get(pair[::-1]))
        self._underside()
        return self.shell.solid()

    def _zone(self, place_):
        return next((zone for zone in self.zones if within([place_], zone.outline)[0]), None)

    def _foot(self, a, b):
        """The heights at which an outer wall ends: over an open storey, or in the ground."""
        zone = self._zone((a + b) / 2 - 0.01 * outward(a, b)[:2])
        return [zone.level(p) if zone else LOW for p in (a, b)]

    def _wall(self, k, pair, beyond):
        """The wall of one triangle along one side, where it stands over what lies beyond."""
        ends, lid, part = self.points[list(pair)], self._lid(k, pair), self.parts[self.owner[k]]
        high, out, middle = [p[2] for p in lid], outward(*ends), ends.mean(0)
        low = self._foot(*ends) if beyond is None else [p[2] for p in self._lid(beyond, pair)]
        rise = [top - foot for top, foot in zip(high, low)]
        if max(rise) < 1e-4:
            return
        if min(rise) < -1e-4:  # the two roofs cross: the wall runs only as far as this one is the higher
            ends, low, high = self._crossed(ends, low, high)
        inner = beyond is not None and (self.owner[beyond] == self.owner[k] or max(rise) < LOW_STEP)
        if inner and max(rise) < 1.0:
            Wall(self.shell, ends, (low, high), (out, (), self.looks[k])).build()
            return
        look, tile = part.walls(out, middle), part.tile(out)
        dress = lambda own: own._replace(drawn=own.drawn or (tile if own.material in PANELS else None), bend=own.bend or look.bend)
        cells = [cell._replace(look=cell.look and dress(cell.look)) for cell in part.cells(out, middle)]
        Wall(self.shell, ends, (low, high), (out, cells, dress(look))).build()

    @staticmethod
    def _crossed(ends, low, high):
        """The part of a wall's line where high is over low."""
        first, last = sorted((tuple(p), foot, top) for p, foot, top in zip(ends, low, high))
        part = (first[2] - first[1]) / (first[2] - first[1] - last[2] + last[1])
        meet = np.round([*(np.array(first[0]) + part * np.subtract(last[0], first[0])), first[1] + part * (last[1] - first[1])], PLACES)
        kept = first if first[2] > first[1] else last
        return (kept[0], tuple(meet[:2])), (kept[1], meet[2]), (kept[2], meet[2])

    def _underside(self):
        """The building's underside: soffits over the open storeys, and the level at the walls' feet everywhere else. It has its own
        triangles, so that the edges of an open storey do not cut the roofs."""
        edge = np.array(self._outline())
        lines = [*self.points[edge], *(line for zone in self.zones for line in closed(zone.outline))]
        spots, faces = triangles(lines)
        faces = faces[between(spots[faces].mean(1), self.points[edge[:, 0]], self.points[edge[:, 1]])]
        owner = self._owners(spots[faces].mean(1), [zone.outline for zone in self.zones])
        sides = {(face[i], face[(i + 1) % 3]): k for k, face in enumerate(faces) for i in range(3)}
        level = lambda k, i: self.zones[owner[k]].level(spots[i]) if owner[k] >= 0 else LOW
        for k, face in enumerate(faces):
            self.shell.add([(*spots[i], level(k, i)) for i in face], self.zones[owner[k]].soffit if owner[k] >= 0 else DARK, DOWN)
        for pair, k in sides.items():
            other = sides.get(pair[::-1], k)
            low, high = ([level(n, i) for i in pair] for n in (other, k))
            if owner[other] != owner[k] and max(np.subtract(high, low)) > 1e-4:
                ends, out = spots[list(pair)], -outward(*spots[list(pair)])
                if min(np.subtract(high, low)) < -1e-4:
                    ends, low, high = self._crossed(ends, low, high)
                Wall(self.shell, ends, (low, high), (out, (), self.zones[owner[k]].back)).build()


# ================================================================ what stands in the walls
def module_line(k):
    return GRID[0] + GRID[1] * k


def half_modules(first, last):
    """Each half of the modules from first to last: the module, and the places of the half's own line and of the module's middle."""
    for k in range(first, last + 1):
        for line in (module_line(k), module_line(k + 1)):
            yield k, (line, module_line(k + 0.5))


def module_cells(area, side):
    """The glass of one of a pier's two long walls, from the table of modules."""
    table, sunk, found = area.modules[side], (0.0, -side * GLASS_DEEP), []
    for bay in table.bays:
        for reach in uncovered(area, side, module_line(bay[0]) + BAY_EDGE, module_line(bay[1] + 1) - BAY_EDGE):
            found += bay_cells(table, bay, reach, sunk)
        found += [Cell(module_line(k), module_line(k + 1), *BAND_H, LIT) for k in bay[2]]
        wide, foot = WIDE_PIER
        found += [Cell(module_line(k) - wide, module_line(k) + wide, foot, BAY_H[1]) for k in range(bay[0] + 1, bay[1] + 1)]
    for first, last in table.strips:
        ends = module_line(first) + BAY_EDGE, module_line(last + 1) - BAY_EDGE
        for k, along in half_modules(first, last):
            start, end = max(ends[0], min(along)), min(ends[1], max(along))
            found.append(Cell(start, end, *STRIP_H, glass(BAY, DRAWINGS["strip"].part, (0, along, STRIP_H), night_of(k)), sunk))
            low, quarter = DRAWINGS["foot"].part, (along[0] + along[1]) / 2
            for ends_ in ((along[0], quarter), (quarter, along[1])):
                spot = max(ends[0], min(ends_)), min(ends[1], max(ends_))
                found.append(Cell(*spot, *STRIP_FOOT, glass(BAY, low, (0, ends_, STRIP_FOOT), night_of(k))))
    places = sorted([(k, LOW_WINDOW) for k in table.low] + [(k, HIGH_WINDOW) for k in table.high])
    for number, (k, rows) in enumerate(places):
        page = UNLIT if k in table.shut or number % DARK_EVERY == DARK_EVERY - 1 else LIT_PAGE
        part = DRAWINGS["teal window" if k in table.shut else table.bars + " window"].part
        for edge in (-WINDOW_HALF, WINDOW_HALF):
            along = module_line(k + 0.5) + edge, module_line(k + 0.5)
            found.append(Cell(*sorted(along), *rows, glass(BAY, part, (0, along, rows), page)))
    return found


def night_of(k):
    """The page of a module's glass."""
    return DIM if k % DIM_EVERY == DIM_EVERY // 2 else LIT_PAGE


def bay_cells(table, bay, reach, sunk):
    """One bay's glass, cut into halves of modules. Where a module has no teal row, plain rows of the picture take its place."""
    (start, end, foot), (first, last, banded), part = reach, bay, DRAWINGS[table.bars].part
    for k, along in half_modules(first, last):
        low, high = max(start, min(along)), min(end, max(along))
        if high - low < 0.01:
            continue
        yield Cell(low, high, foot, BAY_H[1], glass(BAY, part, (0, along, BAY_H), night_of(k)), sunk)
        if k not in banded and not (table.teal and k in (first, last)):
            rows, drawn = UNDER_TEAL
            yield Cell(low, high, *rows, glass(BAY, part.rows(*(h - BAY_H[0] for h in drawn)), (0, along, rows), night_of(k)), sunk)


def uncovered(area, side, start, end):
    """The parts of a bay's glass: from, to and foot. Where a lower building stands against the wall the glass begins over its roof."""
    for (_, last), _, _, top in area.annex if side < 0 else ():
        if start < last - 1 and top > BAY_H[0]:
            yield start, last - COVER_GAP[1], top + COVER_GAP[0]
            start = last + COVER_GAP[0]
    yield start, end, BAY_H[0]


def pier_cells(area):
    """What stands in the walls of a pier: its long ones and its outer end."""
    tables = {side: module_cells(area, side) for side in (1, -1)}
    ends = list(end_cells(area, 0))

    def cells(out, middle):
        for side, t in zip((1, -1), area.walls):
            if out[1] * side > 0.99 and abs(middle[1] - t) < 0.05:
                return tables[side]
        return ends if out[0] > 0.8 and middle[0] > area.end[0] - 0.05 else ()

    return cells


def end_cells(area, which):
    """The glass in a rounded end, in equal fields. Where it shows but some of a bay's rows, it has those rows of the picture."""
    for (low, high), rows, sunk in area.end_glass[which]:
        drawing = DRAWINGS["end" if rows[0] >= BAY_H[0] else "foot"]
        part = drawing.part.rows(*(h - BAY_H[0] for h in rows)) if rows[0] >= BAY_H[0] else drawing.part
        edges = np.linspace(low, high, round((high - low) / END_FIELD) + 1)
        for along in pairwise(map(float, edges)):
            yield Cell(*along, *rows, glass(BAY, part, (1, along, rows), LIT_PAGE), (-GLASS_DEEP, 0.0) if sunk else ())


def places_of(pane):
    """A pane's way out, and the s and t of any place along it: 0 is its first end, 1 its last."""
    (axis, place_), (a, b) = pane.wall, pane.reach
    along = lambda part: a + part * (b - a)
    if axis == "fan":
        out = np.array(pier(185.8 + math.cos(math.radians(along(0.5))), math.sin(math.radians(along(0.5)))))
        turned = lambda part: math.radians(along(part))
        return out, lambda part: pier(FAN_CENTRE_U + FAN_RADIUS * math.cos(turned(part)), FAN_RADIUS * math.sin(turned(part)))
    if axis == "u":
        return np.array(pier(185.8 + facing_of(pane), 0.0)), lambda part: pier(place_, along(part))
    return np.array(pier(185.8, facing_of(pane))), lambda part: pier(along(part), place_)


def pane_cells(pane):
    """An opening of the block as cells: a closed panel, or one for each pane."""
    (out, place_), kind = places_of(pane), pane.kind
    at = lambda part: place_(part)[1]
    sunk = tuple(-pane.deep * out) if pane.deep else ()
    if isinstance(kind, Look):
        yield Cell(*sorted((at(0.0), at(1.0))), *pane.heights, kind, sunk, STEP_SILL if kind is STEP_PANEL else None)
        return
    drawing = DRAWINGS[kind.drawing]
    group = round(drawing.size[0] / PANE)
    for number in range(kind.panes):
        ends = at(number / kind.panes), at((number + 1) / kind.panes)
        along = tuple(place + (sunk[1] if sunk else 0.0) for place in ends)  # the pane stands aside of its opening
        look = glass(WINDOW, drawing.part.column(number % group, group), (1, along, pane.heights), kind.page(number))
        yield Cell(*sorted(ends), *pane.heights, look, sunk)


def block_cells(area):
    """What stands in the walls of the block: the panes of the table on that wall."""
    found = defaultdict(list)
    for pane in area.windows:
        found[pane.wall] += pane_cells(pane)

    def cells(out, middle):
        du, dv = ROOT_HALF * (out[0] + out[1]), ROOT_HALF * (out[1] - out[0])
        u, v = terminal(*middle)
        if min(abs(du), abs(dv)) > 0.05:
            return found["fan", 0]
        return [cell for (axis, place_), own in found.items() for cell in own if axis != "fan" and abs((u if axis == "u" else v) - place_) < 0.05
                and (abs(du) > 0.9) == (axis == "u")]  # fmt: skip

    return cells


def store_cells(area, out, middle):
    """The glass of the storey under the eave, on one of its four sides, and A's closed panel on the terminal's side."""
    facing_u = abs(out[0] + out[1]) > 1.0
    (u, v), part = terminal(*middle), DRAWINGS["store"].part
    reach, own = STORE[int(facing_u)], min(STORE[int(not facing_u)], key=lambda x: abs(x - (u if facing_u else v)))
    spot = (lambda x: pier(own, x)[1]) if facing_u else (lambda x: pier(x, own)[1])
    closed_ = range(*area.closed_store) if area.closed_store and facing_u and own == STORE[0][0] else ()
    count, up = round((reach[1] - reach[0]) / PANE), (EAVE_FOOT + EAVE_RISE - STORE_HIGH, EAVE_FOOT + EAVE_RISE)
    for number, (start, end) in enumerate(pairwise(map(float, np.linspace(*reach, count + 1)))):
        west = ((start + end) / 2 if facing_u else own) < STORE[1][0] + DARK_WEST
        look = glass(BAY, part.column(number % 3, 3), (1, (spot(start), spot(end)), up), UNLIT if west else LIT_PAGE)
        yield Cell(*sorted((spot(start), spot(end))), 0.0, 99.0, STEP_PANEL if number in closed_ else look)


def facing_of(pane):
    """1 where a wall of the block faces away from its middle toward higher u or v, else -1."""
    axis, place_ = pane.wall
    return 1 if place_ > (150.0 if axis == "u" else 20.0) else -1


# ================================================================ the masses
def crested(outline, top, wide):
    """A flush roof that climbs a little to its middle. wide is the shorter side of its outline."""
    return falling(rimmed(outline, ((0.0, top), (wide / 2 + 0.01, top + CREST))), (ROOF,))


def over(outline, plane, look=ROOF):
    """One flat part that covers all of an outline."""
    corners = np.asarray(outline, float)
    return [Facet(rectangle(*zip(corners.min(0) - 1, corners.max(0) + 1)), plane, look)]


def block_masses(area):
    """The step, the glass storey and the ledges round it. The eave and its roof are faces of their own (eave)."""
    cells, white = block_cells(area), lambda *_: WHITE
    dressed = {"walls": white, "cells": cells, "tile": block_tile}
    store, coping = of_block(*STORE), of_block((STEP_U, COPING_U), BLOCK_V)
    blank = lambda *_: PLAIN_WHITE
    yield Mass("glass storey", store, over(store, sloping(EAVE_FOOT + EAVE_RISE)), blank, lambda *at: list(store_cells(area, *at)), lid=False)
    lean = (COPING[1] - COPING[0]) / (COPING_U - STEP_U)
    yield Mass("coping", coping, over(coping, sloping_block(COPING[0], u=(STEP_U, lean)), PLAIN_PANEL), **dressed)
    wide, long, middles, rise = STEP_LIGHTS
    lid = sloping_block(STEP_ROOF[0] + rise, u=(COPING_U + STEP_ROOF[2][0], STEP_ROOF[1]))
    for v in middles:
        reach = v - long / 2, v + long / 2
        pane = of_block((wide[0] + CURB, wide[1] - CURB), (reach[0] + CURB, reach[1] - CURB))
        curb = of_block(wide, reach)
        yield Mass("skylights", pane, over(pane, lid, skylight("pale skylight", reach[0] + CURB, long - 2 * CURB, wide[0])), white, tile=block_tile)
        yield Mass("skylights", curb, over(curb, lid, PLAIN_WHITE), white, tile=block_tile)
    step = of_block((COPING_U, STORE_U), (STORE[1][0], BLOCK_V[1]))
    yield Mass("step roof", step, list(step_roof(step)), **dressed)
    main = of_block((STEP_U, OUTER_U), BLOCK_V)
    ledge = falling([[edge] for edge in rim_of_block(LEDGE)], (PLAIN_PANEL,))
    yield Mass("block", main, [*ledge, *over(main, sloping(LEDGE[-1][1]), PLAIN_PANEL)], **dressed)
    (first, last), wall, top, slope = EAST_LEDGE
    east = of_block((first, last), (BLOCK_V[1], wall))
    yield Mass("lower storey, east", east, over(east, sloping_block(top, v=(wall, slope)), PLAIN_PANEL), **dressed)


def skylight(drawing, start, long, side):
    """The look of a glass lid that runs along v from start, so many metres of it on one piece of the picture. side is the u of its edge."""
    part = DRAWINGS[drawing].part

    def spot(p):
        u, v = terminal(p[0], p[1])
        return (part.x + (v - start) / long * part.wide) / GLASS_SHEET[0], (part.y + 0.5 + (u - side)) / GLASS_SHEET[1]

    return WINDOW._replace(drawn=spot)


def step_roof(outline):
    """The step's roof: behind the east wall's top it first falls inward, more steeply than any eye looks down on it, as far as it lies over the rest,
    which climbs a little toward the glass. Along the coping all of it begins higher and falls into a gutter."""
    level, climb, (wide, begins) = STEP_ROOF
    base = sloping_block(level, u=(COPING_U + wide, climb))
    along_u, along_v = (np.array(pier(185.8 + a, b)) for a, b in ((1.0, 0.0), (0.0, -1.0)))
    corner = np.array(pier(COPING_U, BLOCK_V[1]))
    parts = []
    for (near, high), (far, low) in pairwise(STEP_RAMP):
        plane = sloping_block(high, v=(BLOCK_V[1] - near, (high - low) / (far - near)))
        strip = clipped(clipped(outline, along_v, along_v @ corner + near), -along_v, -(along_v @ corner) - far)
        parts.append((clipped(strip, (plane - base)[1:], -(plane - base)[0]), plane))
    parts.append((outline, base))
    more, edge = sloping_block(begins - level + climb * wide, u=(COPING_U, -(begins - level + climb * wide) / wide)), along_u @ corner + wide
    for ring, plane in parts:
        for piece, height in ((clipped(ring, -along_u, -edge), plane + more), (clipped(ring, along_u, edge), plane)):
            if len(piece) > 2:
                yield Facet([tuple(p) for p in piece], height, ROOF_DARK)


def rim_of_block(section):
    """The three sides of the block's ledge."""
    a, b, c, d = of_block((STEP_U, OUTER_U), BLOCK_V)
    return Edge(a, b, section), Edge(b, c, section), Edge(c, d, section)


def fan_masses(area):
    """The low curved roof between block and pier, with the lower west storey behind the same rim, and its strip of glass."""
    arc, dressed = fan_arc(area), {"tile": block_tile, "cells": block_cells(area)}
    walls = lambda out, middle: WHITE._replace(bend=arc.bend(middle))
    (inner, outer), (white, begins, ends), top = FAN_LIGHT
    for (first, last), glazed in (((white, begins), False), ((begins, ends), True)):
        places = np.linspace(first, last, 1 + math.ceil((last - first) / DRAWINGS["skylight"].size[0]))
        ring = [fan_spot(r, v) for r, vs in ((inner, places[::-1]), (outer, places)) for v in vs]
        lids = over(ring, sloping(top), PLAIN_WHITE)
        for a, b in pairwise(places) if glazed else ():  # each piece of the picture on a flat part of its own; it slants with the strip
            slant = [fan_spot(r, v) for r, v in ((inner - 1, a), (outer + 1, a), (outer + 1, b), (inner - 1, b))]
            lids.insert(0, Facet(slant, sloping(top), skylight("skylight", a, b - a, terminal(*fan_spot(inner, (a + b) / 2))[0])))
        yield Mass("skylights", ring, lids, lambda *_: WHITE, tile=block_tile)
    first = pier(area.west_from, area.west)
    groups = [[Edge(first, arc.points[0], WEST_RIM)], *([Edge(a, b, FAN_RIM)] for a, b in pairwise([*arc.points, pier(OUTER_U - 0.5, FAN_END_V)]))]
    outline = [first, *arc.points, pier(OUTER_U - 0.5, FAN_END_V), pier(OUTER_U - 0.5, BLOCK_V[0] + 0.5), pier(area.west_from, BLOCK_V[0] + 0.5)]
    if area.west_from > STEP_U:
        outline[-1] = pier(area.west_from, BLOCK_V[0])
    roof = [*falling(groups, (PLAIN_PANEL, ROOF_DARK, ROOF_DARK)), *over(outline, sloping(FAN_ROOF), ROOF_DARK)]
    yield Mass("fan", outline, roof, walls, **dressed)


def fan_spot(radius, v):
    return pier(FAN_CENTRE_U + math.sqrt(radius**2 - v**2), v)


def oval_sides(area, oval):
    """The two long sides of an oval from its near end to its far one, that toward -t first, each an Arc."""
    (first, last), places = oval.ends, np.linspace(*oval.ends, OVAL_PIECES + 1)
    for side, wide in ((-1, oval.wide[1]), (1, oval.wide[0])):
        centre = oval.middle, side * (wide - oval.radius)
        reach = lambda s, wide=wide, centre=centre: abs(centre[1]) * -1 + math.sqrt(oval.radius**2 - (s - centre[0]) ** 2)
        if area.round_ovals:
            half = (last - first) / 2 * 1.0005
            reach = lambda s, wide=wide, half=half: wide * math.sqrt(1 - ((s - (first + last) / 2) / half) ** 2)
        yield Arc([(s, side * reach(s)) for s in places], centre, oval.radius)


def oval_mass(area, number, oval):
    low, high = oval_sides(area, oval)
    outline, rim = [*low.points, *high.points[::-1]], area.oval_roof[0][1]
    level = lambda edge: abs(edge.a[0] - edge.b[0]) < 1e-6  # the rim of an end lies level for an eye beside the pier, and as paint it glints (D)
    groups = [[edge._replace(looks=(ROOF,)) if level(edge) else edge for edge in group] for group in rimmed(outline, area.oval_roof)]
    looks = (ROOF,) if len(area.oval_roof) == 2 else (PLAIN_PANEL, ROOF, ROOF)
    (first, last), band = oval.ends, Cell(-999, 999, rim - OVAL_BAND, rim + 1, PLAIN_PANEL)
    ends = (first, first + END_PANEL), (last - END_PANEL, last)
    near = [Cell(*reach, 0, rim, RIB) for reach in ends]
    long, foot, head = OVAL_LOUVRE
    near += [Cell(*reach, foot, head, DARK) for reach in ((ends[0][1], ends[0][1] + long), (ends[1][0] - long, ends[1][0]))]
    far = [Cell(*reach, 0, rim, LOUVRE if k == 0 and area.side > 0 else RIB) for k, reach in enumerate(ends)]
    far += [Cell(138.3, 139.4, 0, rim, RIB)] if area.side > 0 and number == 1 else []
    every_, wide = LOUVRE_POSTS
    posts = np.arange(first + every_ / 2, ends[0][1], every_) if area.side > 0 else ()
    far += [Cell(s - wide / 2, s + wide / 2, 0, rim, RIB) for s in map(float, posts)]

    def cells(out, _):
        return [*((near if out[1] > 0 else far) if abs(out[1]) > 0.5 else ()), band]

    walls = lambda out, middle: PANEL._replace(bend=(high if out[1] > 0 else low).bend(middle) if abs(out[1]) > 0.5 else ())
    roof = [*falling(groups, looks), *over(outline, sloping(area.oval_roof[-1][1]))]
    return Mass("ovals", outline, roof, walls, cells, oval_tile(oval.middle))


def house_mass(area, house):
    """A house on the pier's own wall: the part under the pier's rim has the pier's lit paint."""
    outline, wide = rectangle(house.s, house.t), min(np.ptp(house.s), np.ptp(house.t))
    lit = LIT._replace(drawn=pier_tile((0.0, -1.0)))
    lower = [Cell(-999, 999, LOW - 1, area.rim, lit), *module_cells(area, -1)]  # the bay beside A's house reaches 0.2 m under it
    cells = lambda out, middle: lower if out[1] < -0.99 and abs(middle[1] - area.walls[1]) < 0.05 else ()
    return Mass("houses", outline, crested(outline, house.top, wide), lambda *_: house.look, cells, oval_tile(sum(house.s) / 2))


def pier_masses(area):
    """The long flat pier with all that stands on it."""
    yield from (house_mass(area, house) for house in area.houses if house.own_walls)
    yield from (oval_mass(area, k, oval) for k, oval in enumerate(area.ovals))
    (high, low), arc = area.walls, end_arc(area.end, area.walls[1], area.walls[0])

    def walls(out, middle):
        if out[0] > 0.8 and middle[0] > area.end[0] - 0.05:
            return LIT._replace(bend=arc.bend(middle))
        return LIT if abs(out[1]) > 0.99 and min(abs(middle[1] - high), abs(middle[1] - low)) < 0.05 else PANEL

    inside_block = pier(OUTER_U, 0.0)
    outline = [(area.root, ROOT_T), (area.root, low), *arc.points, (terminal_line(OUTER_U, high), high), inside_block, (-5.0, ROOT_T)]
    yield Mass("pier", outline, area.pier_roof(area), walls, pier_cells(area))
    for (corner, middle), half, section in filter(None, (area.end_piece,)):
        low_arc = end_arc((corner, middle), -half, half)
        begins = area.end[0] - 0.5
        ring = [(begins, -half), *low_arc.points, (begins, half)]
        groups = [[Edge(a, b, section)] for a, b in pairwise(ring)]
        lit = lambda out, spot, own=low_arc: LIT._replace(bend=own.bend(spot) if out[0] > 0.8 else ())
        cells = lambda out, _: list(end_cells(area, 1)) if out[0] > 0.8 else ()
        yield Mass("end piece", ring, [*falling(groups, (PLAIN_PANEL, ROOF, ROOF)), *over(ring, sloping(section[-1][1]))], lit, cells)


def terminal_line(u, t):
    """The s at which the line of a wall at t meets the block's u."""
    return (u - 185.8) / ROOT_HALF - t


def bridge_masses(area):
    """The bridge boxes with their hoods, and the annex."""
    walls = lambda *_: BOX
    for side, wall in zip((1, -1), area.walls):
        for box in area.bridges[side]:
            face, edge, inside_ = side * box.out, side * (box.out - UPPER_BACK), wall - side * 1.2
            ends = box.end, box.wall_end or box.end
            if box.upper:
                near_, far_ = box.start + UPPER_BACK, box.end - UPPER_BACK
                upper = [(near_, inside_), (far_, inside_), (far_, edge), (near_, edge)][:: 1 if side > 0 else -1]
                yield Mass("bridge boxes", upper, over(upper, sloping(box.upper, t=(edge, side * BOX_FALL))), lambda *_: UPPER)
            ring = [(box.start, inside_), (ends[1], inside_), (ends[1], wall), (ends[0], face), (box.start, face)]
            doors = [Cell(box.start + s, box.start + s + DOORS[1], *DOORS[2], DARK) for s in DOORS[0]]
            cells = lambda out, middle, doors=doors: doors if abs(out[1]) > 0.99 else ()
            roof = over(ring, sloping(box.top, t=(face, side * BOX_FALL)), BOX_LEDGE if box.upper else ROOF)
            yield Mass("bridge boxes", ring[:: 1 if side > 0 else -1], roof, walls, cells)
    for reach, out, outer, inner in area.annex:
        ring, wall = rectangle(reach, (-out, area.walls[1])), area.walls[1]
        yield Mass("annex", ring, over(ring, sloping(outer, t=(-out, (inner - outer) / (wall + out)))), walls)


def edge_masses(area):
    """What reaches toward the neighbours: the link, the pieces before the interim walkway, the strip beside the terminal."""
    dressed = {"walls": lambda *_: WHITE, "tile": block_tile}
    for us, vs, section in filter(None, (area.link,)):
        ring = of_block(us, vs)
        roof = [*falling([[Edge(ring[1], ring[2], section)], [Edge(ring[2], ring[3], section)]], (ROOF,)),
                *over(ring, sloping(section[-1][1]))]  # fmt: skip
        lines = [Cell(*LINK_LINES[0], *rows, LINK_LINE) for rows in LINK_LINES[1]]
        yield Mass("link", ring, roof, cells=lambda out, _, own=lines: own if out[0] + out[1] > 1.0 else (), **dressed)
    for ring, top, windows in area.joint:
        cells = lambda out, _, own=windows: [Cell(*place_, DARK) for way, place_ in own if np.dot(out[:2], way) > 0.95]
        yield Mass("walkway joint", list(ring), over(ring, sloping(top)), lambda *_: JOINT_WALL, cells)
    for us, vs, (outer, inner) in filter(None, (area.strip,)):
        ring = of_block(us, vs)
        yield Mass("strip", ring, over(ring, sloping_block(outer, u=(us[0], (inner - outer) / (us[1] - us[0]))), PLAIN_PANEL), **dressed)


def eave(shell, area):
    """The thin roof over the glass storey: its underside, its edge, the climbing coping and the hip. It closes the storey's open top."""
    outer, inner = of_block(*EAVE), of_block(*STORE)
    for (a, b), (c, d) in zip(closed(outer), closed(inner)):
        shell.add([(*a, EAVE_FOOT), (*b, EAVE_FOOT), (*d, EAVE_FOOT + EAVE_RISE), (*c, EAVE_FOOT + EAVE_RISE)], EAVE_UNDER, DOWN)
        shell.add([(*a, EAVE_FOOT), (*b, EAVE_FOOT), (*b, EAVE_TOP), (*a, EAVE_TOP)], PLAIN_PANEL, outward(a, b))
    parts = falling(rimmed(outer, area.main_roof), (PLAIN_PANEL, ROOF, ROOF))
    for part in parts:
        shell.add([(*p, h) for p, h in zip(part.outline, part.height(part.outline))], part.look, UP)


def roof_boxes(area):
    """What stands on the roofs as closed shapes of their own. The roof runs on unbroken under them: a roof cut out round a box ends hidden behind
    it, and an edge there draws dashes on the box."""
    for house in (h for h in area.houses if not h.own_walls):
        outline, tile = rectangle(house.s, house.t), oval_tile(sum(house.s) / 2)
        roof = crested(outline, house.top, min(np.ptp(house.s), np.ptp(house.t)))
        yield standing("houses", area, outline, (house.foot, roof), lambda out, look=house.look, tile=tile: look._replace(drawn=tile(out)))
    deep, high, low = HOOD
    for side, wall in zip((1, -1), area.walls):
        for box in (box for box in area.bridges[side] if box.hood):
            hood = rectangle(box.hood, sorted((wall - 0.05 * side, wall + side * deep)))
            yield standing("hoods", area, hood, (9.0, over(hood, sloping(high, t=(wall, side * (low - high) / deep)))), lambda _: BOX)


def standing(name, area, outline, heights, look):
    """A closed box over a rectangle: heights are its foot and the flat parts of its top, look(out) that of its walls."""
    shell, (foot, roof) = Shell(name, area), heights
    near = min(abs(t) for _, t in outline)
    lean = 0.0 if min(t for _, t in outline) * max(t for _, t in outline) < 0 else FOOT_LEAN  # none where it stands across the pier's middle
    under = lambda p: foot - lean * (abs(p[1]) - near)  # level, it would show through the pier's wall from below
    inside = lambda p, part: within([np.add(p, 1e-4 * np.subtract(np.mean(outline, 0), p))], part.outline)[0]
    top = lambda p: max(float(part.height([p])[0]) for part in roof if inside(p, part))
    for a, b in closed(outline):
        out = outward(a, b)
        shell.add([(*a, under(a)), (*b, under(b)), (*b, top(b)), (*a, top(a))], look(out), out)
    for part in roof:
        ring = part.outline if len(roof) > 1 else outline
        shell.add([(*p, h) for p, h in zip(ring, part.height(ring))], part.look, UP)
    shell.add([(*p, under(p)) for p in outline], DARK, DOWN)
    return shell.solid()


def main_plant(area):
    """The boxes and the screen on the main roof, closed shapes of their own that stand down into it."""
    inside_roof = lambda *_: PLANT_FOOT
    for (us, vs), top in ((box[:2], box[2]) for box in (*MAIN_PLANT, *area.main_plant)):
        plane = sloping_block(top, v=(vs[1], PLANT_FALL / (vs[1] - vs[0])))
        height = lambda s, t, plane=plane: float(plane @ (1, s, t))
        side = PANEL._replace(drawn=lambda p: (sum(terminal(p[0], p[1])) / PIER_TILE[0][0], p[2] / PIER_TILE[1][0]))
        yield block("main roof's plant", area, of_block(us, vs), (inside_roof, height), (side, ROOF, DARK))
    top, walls = SCREEN
    for ring in walls:
        outline = [pier(*p) for p in anticlockwise(ring)]
        yield block("main roof's plant", area, outline, (inside_roof, lambda *_: top), (PLAIN_PANEL, PLAIN_PANEL, DARK))


def anticlockwise(ring):
    size = sum(a[0] * b[1] - b[0] * a[1] for a, b in closed(ring))
    return list(ring) if size > 0 else list(ring)[::-1]


# ================================================================ the open storey
class Front(NamedTuple):
    """A stretch of outer walls over the open storey: their line, anticlockwise, the height of the foot of each piece, how deep the storey is, how far
    its zone reaches out before the line, where the building has a corner the line leaves out."""

    line: tuple
    feet: tuple
    deep: float = UNDER_DEEP
    before: float = 0.5


def offset(path, by):
    """A line so many metres to the left of another: a point for each of its points. A side that would run backwards there is left out."""
    points = [np.asarray(p, float) for p in path]
    ways = [normalised(b - a) for a, b in pairwise(points)]
    lefts = [np.array([-w[1], w[0]]) for w in ways]

    def meet(i, j):
        if abs(ways[i] @ lefts[j]) < 0.01:
            return points[j] + by * lefts[j]
        return np.linalg.solve([lefts[i], lefts[j]], [lefts[i] @ points[i] + by, lefts[j] @ points[j] + by])

    kept = list(range(len(ways)))
    while True:
        corners = [points[0] + by * lefts[kept[0]], *(meet(i, j) for i, j in pairwise(kept)), points[-1] + by * lefts[kept[-1]]]
        ahead = [(b - a) @ ways[k] for k, (a, b) in zip(kept, pairwise(corners))]
        if min(ahead) > MERGED or len(kept) == 1:
            return [corners[sum(k < i for k in kept)] for i in range(len(points))]
        kept.pop(int(np.argmin(ahead)))


def fronts(area):
    """All stretches of the open storey."""
    high, low = area.walls
    near = sorted((box.start, box.wall_end or box.end) for box in area.bridges[1])
    far = sorted([*((box.start, box.wall_end or box.end) for box in area.bridges[-1]), *(reach for reach, *_ in area.annex)])
    yield from (Front(((after[0], high), (before[1], high)), (FOOT,)) for before, after in pairwise(near))
    yield from (Front(((before[1], low), (after[0], low)), (FOOT,)) for before, after in pairwise(far) if after[0] - before[1] > 1)
    yield end_front(area, near[-1][1])
    beside = area.link[0][1] if area.link else OUTER_U
    line = [(near[0][0], high), (terminal_line(beside, high), high)]
    line += [pier(beside, area.link[1][1]), pier(OUTER_U, area.link[1][1])] if area.link else []
    line += [pier(OUTER_U, EAST_LEDGE[1]), pier(EAST_LEDGE[0][0], EAST_LEDGE[1])]
    yield Front(tuple(line), (FOOT, *(BLOCK_FOOT,) * (len(line) - 2)), before=0.5 if area.link else 2.5)
    arc = [p for p in fan_arc(area).points if p[1] < ROOT_T - 1e-3]
    a, b = next(pair for pair in pairwise(fan_arc(area).points) if pair[1][1] > ROOT_T)
    meets = a[0] + (b[0] - a[0]) * (ROOT_T - a[1]) / (b[1] - a[1]), ROOT_T
    line, tail = [pier(area.west_from, area.west), *arc, meets, (area.root, ROOT_T)], [(area.root, low), (far[0][0], low)]
    line += [(area.root, -area.annex[0][1])] if area.annex else tail
    yield Front(tuple(line), (*(BLOCK_FOOT,) * (len(arc) + 1), *(FOOT,) * (len(line) - len(arc) - 2)))


def end_front(area, begins):
    """The open storey round a pier's outer end, from the last box on one side to that on the other."""
    if area.end_piece:
        reach, half, _ = area.end_piece
        line = [(begins, -half), *end_arc(reach, -half, half).points, (begins, half)]
    else:
        points = end_arc(area.end, *area.walls[::-1]).points
        line = [p for p in points if p[0] > begins + 0.05]
        slope = lambda a, b: a[1] + (b[1] - a[1]) * (begins - a[0]) / (b[0] - a[0])
        first, last = (next(pair for pair in pairwise(side) if pair[1][0] > begins) for side in (points, points[::-1]))
        line = [(begins, slope(*first)), *line, (begins, slope(*last))]
    return Front(tuple(line), (FOOT,) * (len(line) - 1), END_DEEP)


def zones(area, stretches):
    """The open storeys as the plan needs them, those that count first in front."""
    for us, vs, height in filter(None, (area.overhang,)):
        yield Zone(of_block(us, vs), np.array([pier(us[0], v) for v in vs]), height, us[1] - us[0], WHITE_UNDER, PLAIN_WHITE)
    for ring, *_ in area.joint:
        yield Zone(list(ring), np.array([ring[1], ring[2]]), JOINT_FOOT, math.inf, WHITE_UNDER, PLAIN_PANEL)
    if area.link:  # the wall's end keeps out of Terminal 1's part of the link (brief, "Where the models end")
        (u, v), top = (164.30, BLOCK_V[1]), 18.10
        ring = of_block((u, OUTER_U + 0.5), (v, EAST_LEDGE[1] + 0.5))
        yield Zone(ring, np.array([pier(u, v), pier(u, EAST_LEDGE[1])]), top, math.inf, WHITE_UNDER, PLAIN_WHITE)
    for front in stretches:
        out, back = offset(front.line, -front.before), offset(front.line, front.deep)
        for first, last in runs_of(front.feet):
            # through the line's own corners, so that two zones meet there
            ring = [*out[first : last + 1], front.line[last], *back[first : last + 1][::-1], front.line[first]]
            ring = [tuple(p) for i, p in enumerate(ring) if math.dist(p, ring[i - 1]) > MERGED]
            yield Zone(ring, np.array(front.line[first : last + 1]), front.feet[first], front.deep, DARK, DARK)


def runs_of(feet):
    """The stretches of pieces with one height: the first point and the last."""
    starts = [0, *(i for i in range(1, len(feet)) if feet[i] != feet[i - 1]), len(feet)]
    return pairwise(starts)


def floors(area, stretches):
    """The dark floors of the open storey, falling outward: without them the satellite picture's roofs would lie in the shade."""
    for number, front in enumerate(stretches):
        parts = [np.asarray(a) + np.subtract(b, a) * k / n for a, b in pairwise(front.line)
                 for n in (math.ceil(math.dist(a, b) / FLOOR_PIECE),) for k in range(n)]  # fmt: skip
        edge, back = ([tuple(p) for p in offset([*parts, np.asarray(front.line[-1])], by)] for by in (FLOOR_FROM, front.deep + 0.01))
        ring = [*edge, *back[::-1]]
        ring = [p for i, p in enumerate(ring) if math.dist(p, ring[i - 1]) > MERGED]
        top = lambda s, t, edge=edge: area.floor[0] if (s, t) in edge else area.floor[1]
        yield block("floors", area, ring, (lambda *_, deep=LOW - 0.03 * (number + 2): deep, top), (DARK, DARK, DARK))


def columns(area, stretches):
    """The columns under the outer walls. Their heads fall inward, so that nothing level lies hidden in what they carry."""
    circle = [(math.cos(a), math.sin(a)) for a in (np.arange(COLUMN_SIDES) + 0.5) * math.tau / COLUMN_SIDES]
    for front in stretches:
        for line, foot in walls_of(front):
            wide, corners = (COLUMN, circle) if foot == FOOT else (BLOCK_COLUMN, ((-1, -1), (1, -1), (1, 1), (-1, 1)))
            for on_wall, way in column_places(line, wide):
                left = np.array([-way[1], way[0]])
                spot = on_wall + (COLUMN_BEHIND + wide / 2) * left
                ring = [tuple(spot + wide / 2 * (x * way + y * left)) for x, y in corners]
                head = lambda s, t, spot=spot, left=left, half=wide / 2, foot=foot: (
                    foot + UNDER_RISE + COLUMN_LEAN * (half - float((np.array([s, t]) - spot) @ left))
                )
                sides = PLAIN_PANEL._replace(bend=(*spot, 1) if corners is circle else ())
                yield block("columns", area, ring, (lambda *_: LOW - 0.02, head), (sides, PLAIN_PANEL, DARK))


def walls_of(front):
    """The straight or gently bent walls of a stretch: the points of each, and the height of its foot."""
    first, line = 0, [np.asarray(p, float) for p in front.line]
    ways = [normalised(b - a) for a, b in pairwise(line)]
    for i in range(1, len(ways) + 1):
        if i == len(ways) or front.feet[i] != front.feet[first] or ways[i] @ ways[i - 1] < 0.95:
            yield line[first : i + 1], front.feet[first]
            first = i


def column_places(line, wide):
    """Where the columns of one wall stand on its line, and the way it runs there: on the module lines along a pier, else one every 12 m or so."""
    pieces = [(a, normalised(b - a), math.dist(a, b)) for a, b in pairwise(line)]
    a, way, long = pieces[0]
    if len(pieces) == 1 and abs(way[0]) > 0.999:
        places = (module_line(np.arange(-4, 23)) - a[0]) * np.sign(way[0])
        return [(a + s * way, way) for s in places if wide / 2 + 0.05 < s < long - wide / 2 - 0.05]
    whole, found = sum(piece[2] for piece in pieces), []
    count = round(whole / COLUMN_EVERY)
    for along in ((k + 0.5) * whole / count for k in range(count)):
        for a, way, long in pieces:
            if along <= long:
                found.append((a + along * way, way))
                break
            along -= long
    return found


# ================================================================ pictures and building
def strokes(places, bars, pixels):
    """How much of level or upright bars covers each place along a piece of the picture. bars are (place, width) in metres."""
    cover = [np.clip((wide / 2 - np.abs(places - at)) * pixels + 0.5, 0, 1) for at, wide in bars]
    return np.max(cover, axis=0) if cover else np.zeros(len(places))


def piece_places(drawing):
    """Where the columns and the rows of one piece of the glass picture lie on its wall, in metres from its lower left corner, with a gutter that
    repeats its edges; and the pixels of the picture it takes."""
    (x, y, *reach), spots, taken = drawing.part, [], []
    for start, wide, metres in zip((x, y), reach, drawing.size):
        a, b = (round((place_ + way * GUTTER + (wide if way > 0 else 0)) * GLASS_PIXELS) for place_, way in ((start, -1), (start, 1)))
        spots.append(np.clip(((np.arange(a, b) + 0.5) / GLASS_PIXELS - start) / wide, 0, 1) * metres)
        taken.append(slice(a, b))
    return *spots, tuple(taken[::-1])


def bars_over(drawing, across, up):
    """How much of each pixel of a piece is a bar."""
    scale = [wide / metres for wide, metres in zip(drawing.part[2:], drawing.size)]
    return np.maximum(
        strokes(up, drawing.levels, GLASS_PIXELS * scale[1])[:, None], strokes(across, drawing.uprights, GLASS_PIXELS * scale[0])[None, :]
    )


def drawn_piece(drawing, rng):
    """One piece of the glass picture with its gutter: its colours, how much of each pixel is a bar, and the pixels it takes."""
    across, up, there = piece_places(drawing)
    face = np.tile(textures.rgb(GLASS), (len(up), len(across), 1))
    for low, high, colour in drawing.panels:
        face[(up >= low) & (up <= high)] = textures.rgb(colour)
    column, row = (np.searchsorted(sorted(at for at, _ in bars), places) for bars, places in ((drawing.uprights, across), (drawing.levels, up)))
    face *= (1 + PANE_VARIES * (2 * rng.random((row.max() + 1, column.max() + 1)) - 1))[row][:, column][..., None]
    bars = bars_over(drawing, across, up)
    return textures.blend(face, textures.rgb(drawing.bars), bars), bars, there


@functools.lru_cache
def draw_glass():
    """The glass picture, rows from the bottom up, and how much of each of its pixels is a bar."""
    wide, high = (round(metres * GLASS_PIXELS) for metres in GLASS_SHEET)
    colour, bars, rng = textures.blank(wide, high, textures.rgb(GLASS)), np.zeros((high, wide)), np.random.default_rng(700)
    for drawing in DRAWINGS.values():
        face, cover, there = drawn_piece(drawing, rng)
        colour[there], bars[there] = face, cover
    return colour, bars


def storey_fall(drawing, up):
    """How much of its light a pane has at each height over its foot: all at a storey's head, SILL_LIGHT at its foot."""
    ends = np.array([0.0, *drawing.storeys, drawing.size[1]])
    storey = np.clip(np.searchsorted(ends, up, side="right") - 1, 0, len(ends) - 2)
    return SILL_LIGHT + (1 - SILL_LIGHT) * (up - ends[storey]) / (ends[storey + 1] - ends[storey])


def draw_light(teal_light):
    """The glass's light at night: a page for each number of PAGE_LIGHT, from the bottom up, each laid out as the glass picture at half its
    pixels. Bars are dark; teal_light is what closed panels have of the light beside them."""
    wide, high = (round(metres * GLASS_PIXELS) for metres in GLASS_SHEET)
    page = np.zeros((high, wide, 3))
    for drawing in DRAWINGS.values():
        across, up, there = piece_places(drawing)
        fall, (level, colour) = storey_fall(drawing, up), drawing.light
        for low, top, paint in drawing.panels:
            fall = np.where((up >= low) & (up <= top), fall * teal_light.get(paint, 0.0), fall)
        page[there] = (fall[:, None] * (1 - bars_over(drawing, across, up)))[..., None] * np.multiply(level, colour)
    page = page.reshape(high // 2, 2, wide // 2, 2, 3).mean((1, 3))
    return textures.to_srgb(np.concatenate([part * page for part in PAGE_LIGHT]))


def draw_joints(pixels, across, up):
    """A tile by which a wall's paint is multiplied. across and up are its joints: place, width and tone, as parts of the tile."""
    covers = lambda joints: [(textures.line(pixels, at * pixels, wide / 2 * pixels, 1.0), tone) for at, wide, tone in joints]
    face = np.ones((pixels, pixels))
    for cover, tone in covers(across):
        face = np.minimum(face, 1 - (1 - tone) * cover[None, :])
    for cover, tone in covers(up):
        face = np.minimum(face, 1 - (1 - tone) * cover[:, None])
    return face[..., None] * np.ones(3)


def draw_tiles():
    """The panels of the piers and those of the blocks. Both wrap both ways."""
    (strong, weak), ((wide, _), (high, _)) = PIER_JOINTS, PIER_TILE
    across = (0.0, strong[0] / wide, strong[1]), (0.5, weak[0] / wide, weak[1])
    up = [(k / 4, joint[0] / high, joint[1]) for k, joint in enumerate((strong, weak) * 2)]
    (metres, _, _), (joint, tone) = BLOCK_TILE, BLOCK_JOINT
    white = [[(k / count, joint / size, tone) for k in range(count)] for count, size in zip(BLOCK_PANELS, metres)]
    return draw_joints(PIER_PIXELS, across, up), draw_joints(BLOCK_PIXELS, *white)


def materials(area):
    pier_panels, block_panels = draw_tiles()
    piers, sheet = textures.image("pier_panels", pier_panels), textures.image("glass", draw_glass()[0])
    pictures = {"white_panel": textures.image("block_panels", block_panels), "pier_panel": piers, "pier_lit": piers, **dict.fromkeys(GLASSES, sheet)}
    light = textures.image("glass_light", draw_light(area.teal_light))
    lights = {**{name: {"glow_image": light} for name in GLASSES}, **{name: {"glow": np.multiply(level, MASTS)} for name, level in area.glow.items()}}
    return {
        name: textures.material(name, colour, rough, base=pictures.get(name), reflection=reflection, tint=shade, **lights.get(name, {}))
        for name, (colour, rough, reflection, shade) in MATERIALS.items()
    }


def png(pixels):
    """An 8-bit PNG with alpha, from rows from the top down. Nothing is multiplied by the alpha."""
    high, wide, _ = pixels.shape
    rows = np.hstack([np.zeros((high, 1), np.uint8), pixels.reshape(high, -1)])  # each row begins with its filter, none
    parts = (b"IHDR", struct.pack(">IIBBBBB", wide, high, 8, 6, 0, 0, 0)), (b"IDAT", zlib.compress(rows.tobytes(), 9)), (b"IEND", b"")
    return b"\x89PNG\r\n\x1a\n" + b"".join(
        struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data)) for kind, data in parts
    )


def dull_bars(path, shine):
    """Takes most of the glass's reflection off its bars: the alpha of the glass picture, which the file then names as its specularTexture too.
    Blender's exporter cannot write that. shine is what a bar keeps."""
    colour, bars = draw_glass()
    tree, blocks = glb._take_apart(path)
    sheet = png(np.round(np.dstack([colour, 1 - (1 - shine) * bars])[::-1] * 255).astype(np.uint8))
    for made in (m for m in tree["materials"] if m["name"] in GLASSES):
        texture = made["pbrMetallicRoughness"]["baseColorTexture"]
        block_ = tree["images"][tree["textures"][texture["index"]]["source"]]["bufferView"]
        blocks[block_] = sheet
        tree["bufferViews"][block_]["byteLength"] = len(sheet)
        made["extensions"]["KHR_materials_specular"]["specularTexture"] = dict(texture)
    glb._put_together(path, tree, blocks)


def place_light(path):
    """Tells the file that the glass's light is a stack of pages, of which the glass picture's own height is one: a scale and a shift that the app can
    do without, so the file does not demand it."""
    tree, blocks = glb._take_apart(path)
    part = 1 / len(PAGE_LIGHT)
    for made in (m for m in tree["materials"] if m["name"] in GLASSES):  # glTF counts from the picture's top
        made["emissiveTexture"]["extensions"] = {"KHR_texture_transform": {"offset": [0, 1 - part], "scale": [1, part]}}
    tree["extensionsUsed"] = sorted({*tree["extensionsUsed"], "KHR_texture_transform"})
    glb._put_together(path, tree, blocks)


def build(area):
    parts = [*block_masses(area), *fan_masses(area), *pier_masses(area), *bridge_masses(area), *edge_masses(area)]
    stretches = list(fronts(area))
    plan = Plan("building", area, parts, list(zones(area, stretches)))
    eave(plan.shell, area)
    solids = [plan.solid(), *roof_boxes(area), *main_plant(area), *floors(area, stretches), *columns(area, stretches)]
    tally = defaultdict(int)
    for solid in solids:
        tally[solid.name] += len(solid.triangles)
    print("TRIANGLES", area.key, dict(tally), "on the building:", by_part(plan))
    return to_object(area.key, solids, materials(area))


def by_part(plan):
    """How many triangles the roofs of each part take, before the walls."""
    tally = defaultdict(int)
    for k in plan.owner:
        tally[plan.parts[k].name] += 1
    return dict(tally)


def write(area, path):
    """Builds one model alone in an empty scene and writes its GLB."""
    views.clear_scene()
    glb.export([build(area)], path)
    glb.slim(path, PLAIN)
    dull_bars(path, area.shine)
    if area.paged:
        place_light(path)


# ================================================================ gates
SHARP = 1663, 7292  # pixels: the focal length of the app's view at 60 and at 15 degrees
WALL_ABOVE, CORNER = 0.5, 3.0  # pixels of wall that must stand over a dash, and on both sides of it, for it to be seen as one
THIN = 0.2  # pixels: a face that shows no higher than this over 7 m is met by none of a pixel's four samples but by chance
FLIGHT_EYES = (150.0, 1000.0, 60.0), (150.0, 1000.0, 5.0)  # where aircraft look from (brief, gate 8)
BEHIND = 7.0  # metres behind an outer wall in which no face may draw dashes
NARROW = 0.2  # metres: sills and ledges narrower than this cover too little of a pixel, and each is seen beside what hides it
WEST_LEDGE = (14.0, 18.0), (-55.0, -50.0), (25.1, 25.3)  # behind the glass storey's far corner, for an aircraft 1 km away
EAVE_CORNERS = ((-104.0, -84.0), (33.0, 54.0), (28.0, 28.2)), ((14.0, 18.0), (-55.0, -50.0), (28.0, 28.2))  # for an aircraft on the ground 1 km away
DASHES_LEFT = {  # s, t and h from and to of the corners where the gate finds one, each judged in a still of the app at 15 degrees
    "boarding-area-a": (
        WEST_LEDGE,
        *EAVE_CORNERS,
        ((-40.0, -38.0), (19.0, 20.0), (18.7, 18.9)),  # the pier's rim beside the link; still from 1 km, h 60
        ((205.0, 206.0), (-8.5, -7.0), (18.8, 19.0)),  # the pier's roof behind the third oval's corner; from the cab, heading 232
        ((11.0, 13.0), (-19.5, -19.2), (18.7, 18.9)),  # the pier's flush roof beside the house's corner; from the cab, heading 244
        ((-19.5, -18.7), (24.0, 26.5), (8.9, 9.2)),  # the ledge on the far side of the first bridge box; from 1 km, h 60
    ),
    "boarding-area-g": (
        WEST_LEDGE,
        *EAVE_CORNERS,
        # the ends of the ovals: clean from the cab; from 1 km at h 60 the third one's far end shows one faint mark, 4 pixels wide
        *(((s, s + 2.4), (-7.6, 7.6), (18.3, 24.1)) for oval in AREA_G.ovals for s in (oval.ends[0], oval.ends[1] - 2.4)),
        ((336.0, 346.0), (17.5, 18.5), (12.5, 19.0)),  # the corners of the pier's end; from 1 km, h 60
    ),
}
LEVELS_LEFT = (  # material and heights in the model, over its own zero
    ("dark_gap", 0.15, 0.96),  # the floors of the open storey, on which the columns stand
    ("dark_gap", 4.1, 4.75),  # its soffits: they climb inward by 0.10 m from the walls' foot
    ("white_panel", 19.0, 19.3),  # the underside of G's step wall over the terminal's roof
    ("roof_pale", 28.5, 29.3),  # the main roof runs on unbroken under its plant: only the edge of a face draws dashes
    ("roof_pale", 17.85, 18.65),  # and so do the piers' roofs, those of G's ovals and of the bridge boxes; and at one corner A's flush pier
    ("roof_pale", 23.4, 24.3),  # roof meets the link's rim, 0.1 m higher
    ("roof_pale", 8.7, 9.45),
    ("roof_pale", 24.3, 25.1),  # behind the east wall's top the step roof falls by 0.13 a metre, more than any eye that sees that wall looks down
    ("pier_panel", 27.6, 28.1),  # the eave's underside, which climbs by 0.04 m only
    ("pier_panel", 23.9, 24.05),  # the rim of G's last oval under the dark box
)
SHARED_RIMS = {"coping": ((126.3, 0.0), 25.95), "eave": ((164.5, 0.0), 28.65), "fan": ((175.8, 0.0), 19.90)}  # u, v and height
SHARED_ROOFS = {"main roof": ((150.0, 0.0), 29.30), "step roof": ((131.0, 0.0), 24.50)}
NEIGHBOURS = {  # their places in the manifest, and h of their own zero in the app (brief, "Where the models end")
    "international-terminal.glb": ((37.6155551, -122.3892691), 162.8, 0.28),
    "terminal-1.glb": ((37.6146691, -122.3854831), 207.8, 0.49),
}


def bearing_way(bearing):
    return np.array([math.sin(math.radians(bearing)), math.cos(math.radians(bearing))])


def metres_from(zero, point):
    """East and north of a point from another, both latitude and longitude, on the ground of the ellipsoid."""
    (lat, lon), (a, e2) = zero, (6378137.0, 0.00669438)
    bend = 1 - e2 * math.sin(math.radians(lat)) ** 2
    east = math.radians(point[1] - lon) * a / math.sqrt(bend) * math.cos(math.radians(lat))
    return np.array([east, math.radians(point[0] - lat) * a * (1 - e2) / bend**1.5])


def as_drawn(area, point):
    """x and y in a model of a latitude and longitude, by the numbers of the manifest alone."""
    place_ = area.entry["position"]
    away, turn = metres_from((place_["lat"], place_["lon"]), point), place_["rotation"]
    return np.array([away @ bearing_way(turn), away @ bearing_way(turn - 90)])


class Gates:
    """Measures one GLB read back from disk, in the brief's s, t and h."""

    def __init__(self, path, area):
        self.area, self.model, self.report = area, glb.Glb(path), measure.Report()
        turn = slice(None, None, area.side)
        self.corners = self.model.corners[:, turn] * [1, area.side, 1] + [0, 0, area.ground]
        across = np.cross(self.corners[:, 1] - self.corners[:, 0], self.corners[:, 2] - self.corners[:, 0])
        self.normals = across / np.maximum(np.linalg.norm(across, axis=1, keepdims=True), 1e-12)
        self.names = np.array([m["name"] for m in self.model.materials])[self.model.material]
        self.raw = measure.Probe(self.model)
        self.probe = measure.Probe(SimpleNamespace(corners=self.corners, materials=self.model.materials, material=self.model.material))
        self.parts = measure.shells(self.model)
        self.paint = measure.Look(self.model)  # the file's colours, and the same for what is left of the reflection
        self.gloss = copy.copy(self.paint)
        self.gloss.pictures = [alpha_of(self.model._view(i["bufferView"])) for i in self.model.json.get("images", [])]

    def met(self, start, way, reach=1000.0):
        """The first face a ray meets: its place, its material and its triangle."""
        return self.probe.hit(np.asarray(start, float), way, reach) or (np.full(3, -99.0), None, None)

    def down(self, s, t, start=45.0):
        return float(self.met((s, t, start), DOWN)[0][2])

    def read(self, table, start, way, reach=30.0):
        """The colour, or with self.gloss the share of the reflection, of the face a ray meets, that face's material and how far away it is."""
        point, name, face = self.met(start, way, reach)
        if name is None:
            return np.zeros(3), None, reach
        own = point * [1, self.area.side, 1] - [0, 0, self.area.ground]
        if table is self.paint:
            return table.base((own, name, face)), name, math.dist(point, start)
        texture = self.model.materials[self.model.material[face]].get("extensions", {}).get("KHR_materials_specular", {}).get("specularTexture")
        return table._at(face, own, texture)[1], name, math.dist(point, start)

    # ------------------------------------------------------------ 1 and 2
    def soundness(self):
        allowed = "KHR_materials_specular", "KHR_texture_transform"
        measure.standard(self.report, self.model, 30_000, megabytes=3, images=4, materials=9, allowed=allowed)
        self.report.at_most("1 materials named obstruction_light", int((self.names == "obstruction_light").sum()), 0)
        self.report.at_most("2 vertex colours over 1", int((self.model.colours > 1 + 1e-6).sum()), 0)
        missing = {
            self.model.materials[p["material"]]["name"] for m in self.model.json["meshes"] for p in m["primitives"]
            if self.model.materials[p["material"]]["name"] not in PLAIN and "TEXCOORD_0" not in p["attributes"]
        }  # fmt: skip
        self.report.near(f"2 materials for pictures without texture places {sorted(missing)}", len(missing), 0, 0)
        trees = [self._tree(self.corners[p["triangles"]]) for p in self.parts]
        boxes = np.array([[f(self.corners[p["triangles"]].reshape(-1, 3), axis=0) for f in (np.min, np.max)] for p in self.parts])
        largest = max(range(len(trees)), key=lambda i: self.parts[i]["volume"])
        found, waiting = {largest}, [largest]
        while waiting:
            i = waiting.pop()
            near = ((boxes[:, 0] <= boxes[i, 1]) & (boxes[:, 1] >= boxes[i, 0])).all(1)
            fresh = [j for j in map(int, np.flatnonzero(near)) if j not in found and trees[i].overlap(trees[j])]
            found.update(fresh)
            waiting += fresh
        loose = [np.round(boxes[i].mean(0), 1).tolist() for i in range(len(trees)) if i not in found]
        self.report.near(f"2 pieces that touch nothing {loose[:6]}", len(loose), 0, 0)

    @staticmethod
    def _tree(faces):
        return BVHTree.FromPolygons(faces.reshape(-1, 3).tolist(), np.arange(3 * len(faces)).reshape(-1, 3).tolist())

    # ------------------------------------------------------------ 3
    def check_points(self):
        """Three places given by latitude and longitude, found in the model through the manifest's numbers and compass bearings alone."""
        turn, ground = self.area.entry["position"]["rotation"], self.area.ground
        airfield = 117.8 if self.area.key.endswith("a") else 27.8  # the bearing across each pier toward the runways (dossier)
        way = lambda bearing: np.array([*(bearing_way(bearing) @ np.array([bearing_way(turn), bearing_way(turn - 90)]).T), 0.0])
        for name, (lat, lon, h, *half) in self.area.checks.items():
            spot = np.append(as_drawn(self.area, (lat, lon)), h - ground)
            if name == "dark box":
                hits = [self.raw.hit(spot + 14 * way(turn + k * 90), -way(turn + k * 90), 14) for k in range(4)]
                sides = [hit[0] if hit and hit[1] == "rib_metal" else np.full(3, 999.0) for hit in hits]
                middle = (sides[0] + sides[2]) / 2 + (sides[1] + sides[3]) / 2 - sum(sides) / 4
                self.report.near(f"3 {name}, its middle off by", math.dist(middle[:2], spot[:2]), 0, 0.3)
                continue
            out = way(airfield)
            hit = self.raw.hit(spot + 6 * out, -out, 12)
            self.report.near(f"3 {name}, off by", math.dist(hit[0], spot) if hit else 99.0, 0, 0.3)
            for aside in (half[0] - 0.3, half[0] + 0.3) if half else ():
                seen = [self.raw.hit(spot + 3 * out + side * aside * way(turn), -out, 3.5) for side in (1, -1)]
                wanted = 2 if aside < half[0] else 0
                self.report.near(f"3 {name}, sides met {aside:.1f} m beside its middle", sum(hit is not None for hit in seen), wanted, 0)

    # ------------------------------------------------------------ 4 to 7
    def extent(self):
        p, (low, high) = self.corners.reshape(-1, 3), self.area.extent
        for name, got, wanted in zip(("s from", "t from", "s to", "t to", "highest"), (*p.min(0)[:2], *p.max(0)), (*low, *high)):
            self.report.near(f"4 {name}", got, wanted, 0.10)  # the brief gives them to 0.1 m
        self.report.at_most("4 lowest", p[:, 2].min(), LOW)

    def heights(self):
        for place_, kind, h in self.area.rims:
            if kind == "walls":
                spots = [(place_, t - math.copysign(0.2, t)) for t in self.area.walls]
            else:
                spots = [(o.middle, side * (wide - 0.2)) for o in self.area.ovals for side, wide in zip((1, -1), o.wide)]
            for s, t in spots:
                self.report.near(f"5 rim, {kind} at {s:.1f}, {t:.1f}", self.down(s, t), h, 0.05)
        shared = {**SHARED_RIMS, **({"link": ((172.0, 70.0), 18.90)} if self.area.link else {})}
        for gate, table in (("5 rim", shared), ("6 roof", SHARED_ROOFS)):
            for name, (place_, h) in table.items():
                self.report.near(f"{gate}, {name} at u, v {place_}", self.down(*pier(*place_)), h, 0.05)
        for s, t, h in self.area.roofs:
            self.report.near(f"6 roof at {s}, {t}", self.down(s, t), h, 0.05)

    def ovals(self):
        rim, off, bent = self.area.oval_roof[0][1], [], []
        for oval in self.area.ovals:
            for side, wide in zip((1, -1), oval.wide):
                centre = np.array([oval.middle, side * (wide - oval.radius), rim - 1])
                for s in np.linspace(oval.ends[0] + 0.5, oval.ends[1] - 0.5, 20):
                    turn = math.asin((s - oval.middle) / oval.radius)
                    way = np.array([math.sin(turn), side * math.cos(turn), 0])
                    off.append(math.dist(self.met(centre + (oval.radius + 4) * way, -way, 12)[0], centre) - oval.radius)
            for end, way in zip(oval.ends, (1, -1)):
                bent += [abs(self.met((end - 3 * way, t, rim - 1), (way, 0, 0), 9)[0][0] - end) for t in (5.3, 5.9, 6.5)]
        self.report.at_most(f"7 the farthest of {len(off)} places on the ovals' arcs from its radius", max(map(abs, off)), 0.03)
        self.report.at_most(f"7 the farthest of {len(bent)} places on their ends from a straight line", max(bent), 0.01)

    # ------------------------------------------------------------ 8
    def dashes(self):
        """No face may begin close behind a wall that an eye sees while the eye sees the face nearly edge-on: where such a face's edge only clips a
        pixel, the app gives it the depth of the face's plane in the pixel's middle, which lies before the wall. A face that runs on there clips
        nothing."""
        found, edges, looked = {}, list(self._begins()), 0
        self.building = set(max(self.parts, key=lambda part: part["volume"])["triangles"].tolist())
        for eye in map(np.array, (*self.area.eyes, *FLIGHT_EYES)):
            for spot, face in edges:
                bad = self._shows(eye, spot, face)
                looked += 1
                if bad:
                    found.setdefault((round(spot[0]), round(spot[1]), round(spot[2], 1)), (*spot, *bad, eye[2]))
        self.report.note("8 places on the edges of level faces looked at", looked)
        inside = lambda bad, box: all(low <= x <= high for x, (low, high) in zip(bad, box))
        kinds = {"walls": [], "boxes": [], "left": []}
        for _, bad in sorted(found.items()):
            left = any(inside(bad, box) for box in DASHES_LEFT[self.area.key])
            kinds["left" if left else "walls" if bad[6] else "boxes"].append([round(float(x), 3) for x in (*bad[:6], bad[7])])
        names = {"walls": "8 where", "boxes": "8 behind boxes that stand on the roofs", "left": "8 left by name, each with its still"}
        for kind, name in names.items():
            self.report.note(f"{name}: how many; s, t, h, metres behind, angle, limit, eye", [len(kinds[kind]), *kinds[kind][:40]])
        self.report.near("8 places where a dash would show on an outer wall", len(kinds["walls"]), 0, 0)

    def _begins(self):
        """Places along every edge where a face that is far from upright ends or bends: the place, one each 2 m or less, and the face's number."""
        whole = np.round(self.corners * 2000).astype(np.int64)
        planes = defaultdict(list)
        lies = np.flatnonzero(np.abs(self.normals[:, 2]) > 0.5)
        for t in lies:
            for i in range(3):
                planes[frozenset((tuple(whole[t][i]), tuple(whole[t][i - 1])))].append(t)
        for t in lies:
            sizes = np.linalg.norm(self.corners[t] - np.roll(self.corners[t], 1, axis=0), axis=1)
            across = np.linalg.norm(np.cross(self.corners[t][1] - self.corners[t][0], self.corners[t][2] - self.corners[t][0])) / sizes.max()
            if across < NARROW or self._is_floor(t):
                continue
            for i in range(3):
                beside = planes[frozenset((tuple(whole[t][i]), tuple(whole[t][i - 1])))]
                if any(k != t and self.normals[k] @ self.normals[t] > 1 - 1e-7 for k in beside):
                    continue
                count = int(sizes[i] / 2) + 1
                for part in (np.arange(count) + 0.5) / count:
                    yield self.corners[t][i - 1] + part * (self.corners[t][i] - self.corners[t][i - 1]), t

    def _shows(self, eye, spot, face):
        """How far behind a wall a hidden edge lies, the angle of its face to the sight, the limit, and whether the wall is the building's own, if the
        face would show there."""
        sight = spot - eye
        far = np.linalg.norm(sight)
        angle = -self.normals[face] @ sight / far
        beyond = (self.corners[face].mean(0) - spot)[:2] @ sight[:2]
        if beyond <= 0 or not 0 < angle < far / (2 * SHARP[0] * 0.05):
            return None
        behind, wall = self._cover(eye, sight)
        for sharp in SHARP:
            pixel = far / sharp
            limit = pixel / (2 * max(behind, 0.05))
            if not (0.05 < behind < BEHIND and angle < limit) or angle * BEHIND < THIN * pixel:
                continue
            aside = CORNER * pixel * np.append(normalised([-sight[1], sight[0]]), 0.0)
            sides = [self._cover(eye, sight + way) for way in (aside, -aside)]
            over = self._cover(eye, sight + [0, 0, WALL_ABOVE * pixel])[0]
            if over > 0.05 and all(b > 0.05 and self.normals[t] @ self.normals[face] < 0.999 for b, t in sides):
                return behind, angle, limit, wall in self.building
        return None

    def _cover(self, eye, sight):
        """How far before a place the first face stands that an eye meets on its way there, and that face's number."""
        far = np.linalg.norm(sight)
        point, name, t = self.met(eye, sight, far + 1)
        return (far - np.linalg.norm(point - eye), t) if name else (0.0, None)

    def _is_floor(self, face):
        """Whether a face is the floor of an open storey, on which the columns stand: it shows on both sides of each."""
        return self.names[face] == "dark_gap" and self.corners[face][:, 2].max() < 1.1

    # ------------------------------------------------------------ 9
    def seams(self, folder):
        """This model in one frame with its neighbours'."""
        for name, path in folder.items():
            theirs = self._neighbour(path, *NEIGHBOURS[name])
            if not len(theirs):  # it stands too far away to meet this model
                continue
            shared = self._in_one_plane(self.corners, theirs) + self._in_one_plane(theirs, self.corners)
            self.report.near(f"9 faces of this model and of {name} in one plane {shared[:5]}", len(shared), 0, 0)
        u, v = terminal(self.corners[:, :, 0], self.corners[:, :, 1])
        upright = np.abs(self.normals[:, 2]) < 0.1
        if self.area.overhang:
            lies = upright & (u.min(1) < 127.54) & (self.corners[:, :, 2].min(1) < 19.19) & (v.max(1) > -61.9) & (v.min(1) < 73.9)
            self.report.near("9 walls inside the International Terminal's", int(lies.sum()), 0, 0)
        if self.area.link:
            self.report.near("9 strip beside the terminal at u 125.5, v 0", self.down(*pier(125.5, 0.0)), 20.26, 0.05)
            point, _, _ = self.met((*pier(167.0, 103.0), 18.5), (*pier(185.8, -1.0), 0.0))
            self.report.near("9 the link's end, v", terminal(*point[:2])[1], 97.64, 0.02)

    def _neighbour(self, path, place_, bearing, zero):
        """Another model's faces in this one's s, t and h, kept where they lie near it."""
        other, own = glb.Glb(path).corners, self.area.entry["position"]
        shift = metres_from((own["lat"], own["lon"]), place_)
        plan = other[:, :, :2] @ np.array([bearing_way(bearing), bearing_way(bearing - 90)]) + shift
        s, t = plan @ bearing_way(own["rotation"]), self.area.side * (plan @ bearing_way(own["rotation"] - 90))
        faces = np.stack([s, t, other[:, :, 2] + zero], axis=2)[:, :: self.area.side]
        low, high = self.corners.reshape(-1, 3).min(0) - 1, self.corners.reshape(-1, 3).max(0) + 1
        return faces[((faces.max(1) > low) & (faces.min(1) < high)).all(1)]

    def _in_one_plane(self, faces, others):
        """Where a face lies within 0.02 m of one of the others that faces the same way."""
        across = np.cross(faces[:, 1] - faces[:, 0], faces[:, 2] - faces[:, 0])
        units, middle = across / np.maximum(np.linalg.norm(across, axis=1, keepdims=True), 1e-12), faces.mean(1, keepdims=True)
        tree, found = self._tree(others), []
        low, high = others.reshape(-1, 3).min(0) - 0.1, others.reshape(-1, 3).max(0) + 0.1
        for k in np.flatnonzero(((faces.max(1) > low) & (faces.min(1) < high)).all(1)):
            for spot in (*(0.8 * faces[k] + 0.2 * middle[k]), middle[k][0]):
                _, normal, _, _ = tree.find_nearest(Vector(spot), 0.0195)
                if normal is not None and normal.dot(Vector(units[k])) > 0.999:
                    found.append(spot.round(1).tolist())
                    break
        return found

    # ------------------------------------------------------------ 10 and 11
    def open_storey(self):
        depths, floors_, missed = [], [], []
        for side, wall in zip((1, -1), self.area.walls):
            taken = [(box.start, box.wall_end or box.end) for box in self.area.bridges[side]]
            taken += [reach for reach, *_ in self.area.annex] if side < 0 else []
            free = lambda s, taken=taken: all(not a - 1 < s < b + 1 for a, b in taken)
            first = max(self.area.root + 1, 5.0) if side < 0 else terminal_line(self.area.link[0][1] if self.area.link else OUTER_U - 0, wall) + 6
            for k in range(-3, 21):
                s = module_line(k + 0.5)
                if first < s < self.area.end[0] - 6 and free(s):
                    point, name, _ = self.met((s, wall + side, 3.0), (0, -side, 0))
                    depths.append(abs(wall - point[1]) if name == "dark_gap" else 99.0)
            for s in np.arange(math.ceil(first / 20) * 20, self.area.end[0] - 5, 20.0):
                point, name, _ = self.met((s, wall - 2 * side, 3.0), DOWN)
                if free(s):
                    floors_.append(float(point[2]))
                    missed += [] if name == "dark_gap" else [float(s)]
        self.report.at_least("10 places looked at between columns", len(depths), 20)
        self.report.at_most("10 back wall, farthest from 4.7 m behind", max(abs(d - UNDER_DEEP) for d in depths), 0.02)
        self.report.near(f"10 places under the walls without a floor {missed}", len(missed), 0, 0)
        wanted = 0.65 if self.area.key.endswith("a") else 0.85  # brief, gate 10
        self.report.at_least(f"10 lowest of {len(floors_)} places on the floor", min(floors_), wanted)

    def bridges(self):
        """Counts the boxes that stand where the table has them, and reads their tops and hoods."""
        for side, wall in zip((1, -1), self.area.walls):
            sound = []
            for box in self.area.bridges[side]:
                face, middle = side * box.out, (box.start + box.end) / 2
                met = lambda s, face=face, box=box, side=side: self.met((s, face + 2 * side, box.top - 1), (0, -side, 0), 2.5)[0][1]
                front = lambda s, met=met, face=face: abs(met(s) - face) < 0.01
                edges = front(box.start + 0.05) and front(box.end - 0.05) and not front(box.start - 0.05) and not front(box.end + 0.05)
                top = abs(self.down(middle, face - 0.1 * side) - box.top) < 0.05
                behind = [(sum(box.hood) / 2, 0.05, HOOD[1])] if box.hood else []
                behind += [(middle, box.out - abs(wall) - UPPER_BACK - 0.1, box.upper)] if box.upper else []
                sound.append(edges and top and all(abs(self.down(s, wall + far * side) - h) < 0.05 for s, far, h in behind))
            wanted = {("a", 1): 5, ("a", -1): 4, ("g", 1): 6, ("g", -1): 4}[self.area.key[-1], side]  # brief, gate 11
            self.report.near(f"11 bridge boxes toward {'+t' if side > 0 else '-t'} {sound}", sum(sound), wanted, 0)
        for (first, last), out, outer, inner in self.area.annex:
            tops = [self.down((first + last) / 2, t) for t in (-out + 0.02, self.area.walls[1] - 0.02)]
            for name, got, h in zip(("outside", "at the wall"), tops, (outer, inner)):
                self.report.near(f"11 annex from {first}, top {name}", got, h, 0.05)

    # ------------------------------------------------------------ 12 to 14
    def _module_places(self, heights):
        """Places 1 m beside the middle of every module of both long walls, wherever no lower building stands before them: the wall's side and t, the
        module, s and h."""
        for side, wall in zip((1, -1), self.area.walls):
            before = [(box.start, box.wall_end or box.end, max(box.top, box.upper, HOOD[1] if box.hood else 0)) for box in self.area.bridges[side]]
            before += [(*reach, max(tops)) for reach, _, *tops in self.area.annex] if side < 0 else []
            begins = self.area.root if side < 0 else JOINT_ENDS
            for k, aside, h in itertools.product(range(-3, 19), (-1, 1), heights):
                s = module_line(k + 0.5) + aside
                if begins < s < self.area.end[0] and not any(a - 0.1 < s < b + 0.1 and h < top + 0.2 for a, b, top in before):
                    yield side, wall, k, s, h

    def modules(self):
        """Glass or wall in every module of both long walls, as the table says."""
        looked, wrong = 0, []
        for side, wall, k, s, h in self._module_places((8.0, 11.0, 14.0)):
            point, name, _ = self.met((s, wall + side, h), (0, -side, 0), 1.5)
            looked += 1
            table = self.area.modules[side]
            if name != ("bay_glass" if is_glass(table, k, h) else "pier_lit") or abs(abs(point[1] - wall) - 0.075) > 0.09:
                wrong.append((side, k, h, name))
        self.report.at_least("12 places looked at in the modules", looked, 150)
        self.report.near(f"12 places that are not glass or wall as the table says {wrong[:6]}", len(wrong), 0, 0)

    def outer_ends(self):
        far = max(self.area.end) + 15
        heights = (8.0, 11.0, 14.0) if not self.area.end_piece else (8.0, 11.0, 15.0)  # brief, gate 13
        for h in heights:
            self.report.near(f"13 glass in the outer end at h {h:g}", int(self.met((far, 0.6, h), (-1, 0, 0), 30)[1] == "bay_glass"), 1, 0)

    def _kind(self, spot, out, h):
        """What a wall of the block is at one place: its material, whether it is darker than white panel, and how far it is sunk."""
        colour, name, far = self.read(self.paint, (*(np.asarray(spot) + 0.9 * out[:2]), h), (*-out[:2], 0), 3.0)
        dull = name == "white_panel" and measure.lightness(colour) < 0.97 * measure.lightness(textures.to_linear(textures.rgb("#E6E6E1")))
        return name, dull, round(far - 0.9, 1)

    def block_windows(self):
        """Every opening of the block's table, at its middle and 1 m outside each of its edges."""
        wrong, sunk = [], 0
        for pane in self.area.windows:
            out, at = places_of(pane)
            low, high = pane.heights
            aside = 1 / math.dist(at(0.0), at(1.0))
            own = self._kind(at(0.5), out, (low + high) / 2)
            closed_, wanted = isinstance(pane.kind, Look), pane.kind.material if isinstance(pane.kind, Look) else "block_glass"
            sunk += closed_ and pane.wall == ("u", STEP_U) and own == ("white_panel", True, WINDOW_DEEP)
            round_ = [self._kind(at(part), out, (low + high) / 2) for part in (-aside, 1 + aside)]
            round_ += [self._kind(at(0.45), out, h) for h in (low - 1, high + 1)]  # beside the middle, where a joint may stand
            if own != (wanted, wanted == "white_panel", pane.deep) or own in round_:
                wrong.append((pane.wall, pane.reach[0], own))
        self.report.near(f"14 openings of the block, of {len(self.area.windows)}, that are not as in the table {wrong[:4]}", len(wrong), 0, 0)
        self.report.near("14 closed panels sunk in the step wall", sunk, 12, 0)
        middle = sum(STEP_LIGHTS[0]) / 2
        lights = [self.met((*pier(middle, v), 45.0), DOWN)[1] == "block_glass" for v in STEP_LIGHTS[2]]
        self.report.near("14 skylights in the step roof", sum(lights), 6, 0)
        shut = (50, 55, 60) if self.area.key.endswith("a") else ()  # brief, gate 14: v on the terminal's side
        for v in (47, 50, 55, 60, 63):
            name = self.met((*pier(STORE[0][0] - 0.9, v), 27.0), (*pier(186.8, 0.0), 0), 3.0)[1]
            self.report.near(f"14 glass storey, terminal's side at v {v}: {name}", int(name == ("white_panel" if v in shut else "bay_glass")), 1, 0)

    # ------------------------------------------------------------ 15 and 16
    def reflection(self):
        """How strongly the glass reflects, on panes and on bars."""
        for name in GLASSES:
            made = self.model.materials[self.model.material_named(name)]["extensions"]["KHR_materials_specular"]
            self.report.near(f"15 {name}: strength of its reflection", made.get("specularFactor", 1.0), 0.3, 0.001)
            self.report.near(f"15 {name}: colour of its reflection", max(made["specularColorFactor"]), 7.667, 0.001)
            self.report.near(f"15 {name}: has a specularTexture", int("specularTexture" in made), 1, 0)
        (_, k, _), wall = self.area.modules[1].bays[0], self.area.walls[0]
        s, east = module_line(k) + 2, EAST_LEDGE[1] + 0.9
        ways = {"bay": ((0, -1, 0), [((s, wall + 1, h), kept) for h, kept in ((9.27, 0.1), (12.31, 0.1), (14.0, 1.0), (8.0, 1.0))])}
        ways["block"] = ((*pier(185.8, -1.0), 0), [((*pier(u, east), 15.0), kept) for u, kept in ((142.4, 0.1), (140.9, 1.0))])
        for name, (way, places) in ways.items():
            for start, kept in places:
                got = float(np.mean(self.read(self.gloss, start, way)[0]))
                self.report.near(f"15 {name}: share of the reflection at {np.round(start, 1).tolist()}", got, kept, 0.02)

    def paints(self):
        """The finished colours of every row of the brief's table of materials."""
        area, (_, k, _) = self.area, self.area.modules[1].bays[0]
        wall, s = area.walls[0] + 1, module_line(k) + 2
        oval, tower = area.ovals[0], area.houses[0]
        inward, east = (*pier(185.8, -1.0), 0), lambda u, h, v=BLOCK_V[1]: (*pier(u, v + 0.9), h)
        table = [  # what, where a ray starts, its way, material, colour, how far a channel may be off, of 255
            ("block", east(140.3, 23.55), inward, "white_panel", "#E6E6E1", 3),
            ("tan panel, east", east(132.5, 21.4), inward, "white_panel", "#BAB8B3", 3),
            ("tan panel, west", (*pier(132.5, BLOCK_V[0] - 0.9), 21.4), (*pier(185.8, 1.0), 0), "white_panel", "#DAD3C3", 3),
            ("step wall's panel", (*pier(125.2, 91.2), 22.2), (*pier(186.8, 0.0), 0), "white_panel", "#AAA8A6", 3),
            ("pier", (101.4, wall, 16.1), (0, -1, 0), "pier_lit", "#B7BABC", 3),
            ("oval", (oval.middle + 2, oval.wide[0] + 1, 22.16), (0, -1, 0), "pier_panel", "#B7BABC", 3),
            ("pier's roof", (110, -3, 45), DOWN, "roof_pale", "#B9B4A8", 3),
            ("step roof", (*pier(131.0, 0.0), 45), DOWN, "roof_pale", "#7F7B73", 3),
            ("step roof's skylight", (*pier(sum(STEP_LIGHTS[0]) / 2, STEP_LIGHTS[2][1]), 45), DOWN, "block_glass", PALE_LIGHT, 15),
            ("dark box", (sum(tower.s) / 2, tower.t[1] + 1, 30.0), (0, -1, 0), "rib_metal", "#989CA0", 3),
            ("bridge box", (sum(area.bridges[1][1][:2]) / 2, area.bridges[1][1].out + 1, 8.6), (0, -1, 0), "bridge_box", "#ACACA9", 3),
            ("bay, glass", (s, wall, 14.0), (0, -1, 0), "bay_glass", GLASS, 6),
            ("bay, teal row", (s, wall, 11.8), (0, -1, 0), "bay_glass", TEAL, 12),
            ("bay, bar", (s, wall, 9.27), (0, -1, 0), "bay_glass", BAY_BARS, 3),
            ("block's window, glass", east(140.9, 15.0, EAST_LEDGE[1]), inward, "block_glass", GLASS, 6),
            ("block's window, teal", east(140.9, 12.8, EAST_LEDGE[1]), inward, "block_glass", BLOCK_TEAL, 12),
            ("block's window, bar", east(142.4, 12.8, EAST_LEDGE[1]), inward, "block_glass", BLOCK_BARS, 3),
            ("open storey", (module_line(5.5), wall, 3.0), (0, -1, 0), "dark_gap", "#3A3C3E", 3),
        ]
        for what, start, way, material, colour, off in (*table, *self._own_paints()):
            got, name, _ = self.read(self.paint, start, way, 60.0)
            wanted = textures.rgb(colour) if isinstance(colour, str) else textures.to_srgb(colour)
            self.report.near(f"16 {what} is of {material}, not {name}", int(name == material), 1, 0)
            self.report.at_most(f"16 {what}: a channel's largest difference, of 255", float(measure.farthest(got, wanted)), off)

    def _own_paints(self):
        """The rows of that table for windows with a teal panel and for what one of the two models alone has."""
        area, part_of = self.area, lambda colour, share: textures.to_linear(textures.rgb(colour)) * share
        side, k = (-1, 6) if area.key.endswith("a") else (1, 12)  # brief, "The parts of a bay"
        for h, what, colour, off in ((8.2, "panel", TEAL, 12), (6.7, "foot", GLASS, 6)):
            start = module_line(k + 0.5) + 1, area.walls[0 if side > 0 else 1] + side, h
            yield f"teal window's {what}", start, (0, -side, 0), "bay_glass", colour, off
        if area.link:
            louvre, wall = area.ovals[0].ends[0] + LOUVRE_POSTS[0], pier(area.link[0][1] + 1, 77.0)
            yield "louvre", (louvre, -20.0, 21.5), (0, 1, 0), "rib_metal", part_of("#989CA0", 0.6), 3
            for h in (8.32, 12.88):
                yield f"line on the link at h {h}", (*wall, h), (*pier(184.8, 0.0), 0), "white_panel", part_of("#E6E6E1", 0.7), 3
        if area.joint:
            yield "walkway joint", (-43.0, 37.4, 16.5), (0, -1, 0), "bridge_box", part_of("#ACACA9", 0.85), 3
            yield "its window toward the airfield", (-38.4, 37.4, 15.0), (0, -1, 0), "dark_gap", "#3A3C3E", 3
            yield "its window on the cut corner", (-47.19, 31.80, 14.4), (0.716, -0.698, 0), "dark_gap", "#3A3C3E", 3

    # ------------------------------------------------------------ 17
    def light(self, start, way, reach=30.0):
        """The light at night of the face a ray meets, linear, read through the scale and shift the file gives the picture; and its material."""
        point, name, face = self.met(start, way, reach)
        if name is None:
            return np.full(3, -9.0), None
        made = self.model.materials[self.model.material[face]]
        factor, picture = np.array(made.get("emissiveFactor", (0, 0, 0)), float), made.get("emissiveTexture")
        if picture is None:
            return factor, name
        own, moved = point * [1, self.area.side, 1] - [0, 0, self.area.ground], picture.get("extensions", {}).get("KHR_texture_transform", {})
        spot = np.linalg.lstsq(np.column_stack(self.model.corners[face]), own, rcond=None)[0] @ self.model.uvs[face]
        u, v = spot * moved.get("scale", (1, 1)) + moved.get("offset", (0, 0))  # as stored, v runs from the picture's top down
        drawn = self.paint.pictures[self.model.json["textures"][picture["index"]]["source"]]
        return factor * drawn[int((1 - v) % 1 * drawn.shape[0]), int(u % 1 * drawn.shape[1])], name

    def lights(self):
        """What glows at night, what does not, and how much."""
        glows = {m["name"]: m.get("emissiveFactor", (0, 0, 0)) for m in self.model.materials}
        found = sorted(name for name, factor in glows.items() if max(factor) > 0)
        self.report.near(f"17 materials that glow {found}", int(found == sorted((*GLASSES, *WALL_GLOW))), 1, 0)
        for name, level in WALL_GLOW.items():
            self.report.near(f"17 {name}, red", glows[name][0], level, 0.001)
            self.report.at_most(f"17 {name}, the strongest channel", max(glows[name]), 0.047)
        self._pier_light()
        self._block_light()
        middle = sum(STEP_LIGHTS[0]) / 2
        lids = [self.light((*pier(middle, v), 45.0), DOWN)[0] for v in STEP_LIGHTS[2]]
        lids += [self.light((*fan_spot(sum(FAN_LIGHT[0]) / 2, v), 45.0), DOWN)[0] for v in np.arange(3.0, 46, 4)]
        self.report.near(f"17 the most light on {len(lids)} places of the skylights", max(float(light.max()) for light in lids), 0, 0)

    def _pier_light(self):
        """The light in every module of both long walls, at the foot of A's high strips and in the outer end, as the brief's table has it."""
        looked, wrong = defaultdict(int), []
        for side, wall, k, s, h in self._module_places((7.7, 9.27, 10.0, 11.8, 13.8, 16.2)):
            wanted = night_wanted(self.area.modules[side], k, h)
            got = self.light((s, wall + side, h), (0, -side, 0), 1.5)[0]
            looked["dark" if wanted == 0 else "lit"] += 1
            if np.abs(got - np.multiply(wanted, MASTS if wanted == WALL_GLOW["pier_lit"] else NEUTRAL)).max() > 0.12 * wanted + 0.002:
                wrong.append((side, k, h, round(float(got[0]), 3), round(wanted, 3)))
        self.report.note("17 places read in the modules", dict(looked))
        self.report.near(f"17 places in the modules whose light is not as in the table {wrong[:6]}", len(wrong), 0, 0)
        far, bay = max(self.area.end) + 15, DRAWINGS["end"]
        spots = [((module_line(15.5) + 1, wall + side, 5.4), (0, -side, 0)) for side, wall in zip((1, -1), self.area.walls)]
        for start, way in (*spots, ((far, 0.9, 5.4), (-1, 0, 0))) if self.area.modules[1].strips else ():
            got, name = self.light(start, way)
            self.report.near(f"17 the dark foot at {np.round(start, 1).tolist()}, of {name}, strongest channel", float(got.max()), 0, 0)
        for h in (8.0, 11.4, 16.2):
            wanted = BAY_LIGHT * float(storey_fall(bay, h - BAY_H[0]))
            self.report.near(f"17 the outer end at h {h:g}, red", self.light((far, 0.9, h), (-1, 0, 0))[0][0], wanted, 0.1 * wanted)

    def _block_light(self):
        """The light of every pane of the block's windows and of the glass storey, and the share of the windows that is lit."""
        wrong, pages = [], []
        for pane in (pane for pane in self.area.windows if isinstance(pane.kind, Glazing)):
            (out, at), drawing = places_of(pane), DRAWINGS[pane.kind.drawing]
            rows = ((0.81, 1.0), (0.38, 1 / 3)) if pane.kind.drawing == "lower" else ((0.25, 1.0), (0.75, 1 / 3))
            for number in range(pane.kind.panes):
                start = np.asarray(at((number + 0.4) / pane.kind.panes)) + 0.9 * out[:2]
                pages.append(pane.kind.page(number) == LIT_PAGE)
                for up, part in rows:
                    wanted = pages[-1] * WINDOW_LIGHT * part * float(storey_fall(drawing, up * drawing.size[1]))
                    got = self.light((*start, pane.heights[0] + up * float(np.diff(pane.heights)[0])), (*-out[:2], 0), 3.0)[0]
                    wrong += [] if np.abs(got - np.multiply(wanted, COOL)).max() < 0.12 * wanted + 0.002 else [(pane.wall, number, up)]
        self.report.near(f"17 panes of the blocks whose light is not as in the table {wrong[:6]}", len(wrong), 0, 0)
        self.report.near(f"17 share of the blocks' {len(pages)} panes that is lit", sum(pages) / len(pages), 0.80, 0.07)
        up, foot = 1.9, EAVE_FOOT + EAVE_RISE - STORE_HIGH
        lit = STORE_LIGHT * float(storey_fall(DRAWINGS["store"], up))
        read = [(v, self.light((*pier(STORE[0][1] + 0.5, v), foot + up), (*pier(184.8, 0.0), 0), 3.0)[0][0]) for v in np.arange(-47.0, 96, 3.03)]
        off = [round(float(v), 1) for v, red in read if abs(red - (lit if v > STORE[1][0] + DARK_WEST + 0.2 else 0)) > 0.1 * lit]
        self.report.near(f"17 places on the glass storey whose light is not as in the table {off[:6]}", len(off), 0, 0)


JOINT_ENDS = -36.0  # s: before this the link or the pieces at the interim walkway stand before the airfield wall


def is_glass(table, k, h):
    """Whether a module of a pier's wall is glass at a height, 1 m beside its middle, by the table alone."""
    inside = lambda rows: rows[0] < h < rows[1]
    for first, last, banded in table.bays:
        if first <= k <= last:
            return inside(BAY_H) and not (k in banded and inside(BAND_H))
    strip = any(first <= k <= last for first, last in table.strips) and inside(STRIP_H)
    return strip or (k in table.low and inside(LOW_WINDOW)) or (k in table.high and inside(HIGH_WINDOW))


def night_wanted(table, k, h):
    """The light of a module at a height, 1 m beside its middle, by the brief's table: red, where the colour's red is 1."""
    if not is_glass(table, k, h):
        return WALL_GLOW["pier_lit"]
    small = sorted([(j, LOW_WINDOW) for j in table.low] + [(j, HIGH_WINDOW) for j in table.high])
    for number, (j, rows) in enumerate(small):
        if j == k and rows[0] < h < rows[1]:
            lit = k not in table.shut and number % DARK_EVERY != DARK_EVERY - 1
            return SMALL_LIGHT * lit * float(storey_fall(DRAWINGS["barred window"], h - rows[0]))
    ends = any(k in bay[:2] for bay in table.bays)
    if h in HEAVY or (table.teal and ends and TEAL_ROW[0] < h < TEAL_ROW[1]):
        return 0.0
    return BAY_LIGHT * (DIM_PART if k % DIM_EVERY == DIM_EVERY // 2 else 1.0) * float(storey_fall(DRAWINGS["barred"], h - BAY_H[0]))


def alpha_of(data):
    """The alpha of a PNG with rows without a filter, as png() writes it, from the bottom up; 1 for one without alpha."""
    wide, high, _, kind = struct.unpack(">IIBB", data[16:26])
    if kind != 6:
        return np.ones((high, wide, 1))
    at, packed = 8, b""
    while at + 8 <= len(data):
        size, name = struct.unpack(">I4s", data[at : at + 8])
        packed += data[at + 8 : at + 8 + size] if name == b"IDAT" else b""
        at += size + 12
    rows = np.frombuffer(zlib.decompress(packed), np.uint8).reshape(high, 1 + 4 * wide)
    if rows[:, 0].any():
        raise ValueError("a picture whose rows have a filter is not read here")
    return rows[::-1, 4::4, None] / 255


# ---------------------------------------------------------------- 18, and all of them
def measure_manifest(report, paths, out):
    """Installs both models into a copy of the airport's folder, then every other entry again, and compares the folders."""
    here, draft = REPO / "scenery" / AIRPORT, out / "draft" / AIRPORT
    shutil.copytree(here, draft, dirs_exist_ok=True)
    for area in AREAS:
        manifest.install(draft, AIRPORT, paths[area.key], area.entry)
    text = (draft / "manifest.json").read_text(encoding="utf-8")
    before, after = json.loads((here / "manifest.json").read_text(encoding="utf-8")), json.loads(text)
    own = {area.key for area in AREAS}
    others = [m for m in before["models"] if m["id"] not in own]
    report.near("18 entries of other models lost or changed", sum(m not in after["models"] for m in others), 0, 0)
    report.near("18 entries of these models", sum(area.entry in after["models"] for area in AREAS), 2, 0)
    files = [p for p in here.iterdir() if p.name != "manifest.json" and p.stem not in own]
    changed = [p.name for p in files if p.read_bytes() != (draft / p.name).read_bytes()]
    report.near(f"18 other files whose bytes changed, of {len(files)} {changed}", len(changed), 0, 0)
    kept = all(after[key] == before[key] for key in ("version", "removes", "cameraPosition"))
    report.near(f"18 version {after['version']}, removes and the camera's place kept", int(kept), 1, 0)
    for entry in [*others, *(area.entry for area in AREAS)]:
        manifest.install(draft, AIRPORT, draft / entry["modelFile"], entry)
    report.near("18 the manifest is the same whoever installs last", int((draft / "manifest.json").read_text(encoding="utf-8") == text), 1, 0)


def measure_area(area, path, neighbours, levels=True):
    gates = Gates(path, area)
    gates.soundness()
    for check in (gates.check_points, gates.extent, gates.heights, gates.ovals, gates.dashes, gates.open_storey, gates.bridges):
        check()
    gates.seams(neighbours)
    for check in (gates.modules, gates.outer_ends, gates.block_windows, gates.reflection, gates.paints, gates.lights):
        check()
    if levels:
        measure.hidden_levels(gates.report, gates.model, LEVELS_LEFT)
    return gates.report


def banded(table):
    """A wall's table with a grey band in every bay: a known fault on G."""
    return table._replace(bays=tuple((first, last, (first + 1, first + 2)) for first, last, _ in table.bays))


def as_bay(table):
    """A wall's table with its high strips as full bays: a known fault."""
    return table._replace(bays=(*table.bays, *((first, last, ()) for first, last in table.strips)), strips=())


def dark(table):
    """A wall's table without its teal windows: a known fault."""
    return table._replace(shut=())


BREAKS = {  # the table that is changed, how, and words of the measures that must fail
    "G built with +Y toward +t": (AREA_G, {"side": 1}, ("3 ",)),
    "faces not turned for G": (AREA_G, {"turned": False}, ("shapes that face inward",)),
    "level roof 0.5 m behind the rim of G's ovals": (AREA_G, {"oval_roof": ((0.0, 24.10), (0.4, 24.06), (0.5, 23.60), (0.6, 23.60))}, ("8 ",)),
    "main roof level at 28.80 behind its coping": (AREA_A, {"main_roof": ((0.0, 28.65), (1.7, 29.00), (1.8, 28.80), (14.6, 28.80))}, ("8 ", "6 ")),
    "ovals as ellipses": (AREA_A, {"round_ovals": True}, ("7 ",)),
    "lower storey of G carried to mirrored u 126.1": (AREA_G, {"overhang": ()}, ("9 ",)),
    "the strip over A's gap left out": (AREA_A, {"strip": ()}, ("9 ",)),
    "G's floor at A's height": (AREA_G, {"floor": AREA_A.floor}, ("10 ",)),
    "the grey band on G's bays": (AREA_G, {"modules": {side: banded(table) for side, table in AREA_G.modules.items()}}, ("12 ",)),
    "A's modules 14 to 16 as a full bay": (AREA_A, {"modules": {side: as_bay(table) for side, table in AREA_A.modules.items()}}, ("12 ",)),
    "A's glass storey without its closed panel": (AREA_A, {"closed_store": ()}, ("14 ",)),
    "dark glass where G's windows are teal": (AREA_G, {"modules": {side: dark(table) for side, table in AREA_G.modules.items()}}, ("16 ",)),
    "bars with full reflection": (AREA_G, {"shine": 1.0}, ("15 ",)),
    "the masts' light on the blocks' white walls too": (AREA_A, {"glow": {**WALL_GLOW, "white_panel": WALL_GLOW["pier_lit"]}}, ("17 ",)),
    "the bays' teal rows lit as their glass": (AREA_A, {"teal_light": {**TEAL_LIGHT, TEAL: 1.0}}, ("17 ",)),
    "no page given to the picture of the light": (AREA_G, {"paged": False}, ("17 ",)),
}


def prove(out, neighbours):
    """Builds each known fault and shows that the gate named beside it fails."""
    silent = []
    for name, (area, change, words) in BREAKS.items():
        path = out / "broken.glb"
        write(area._replace(**change), path)
        failed = [row["measure"] for row in measure_area(area, path, neighbours, levels=False).failed]
        for word in words:
            caught = [m for m in failed if m.startswith(word) or (not word[0].isdigit() and word in m)]
            print(f"PROVED {bool(caught)} | {name} | {word.strip()} | {caught[:3]}")
            silent += [] if caught else [name]
    if silent:
        raise SystemExit(f"these faults went unseen: {silent}")


# ================================================================ stills (brief, "Stills")
STATION, AERIAL = (2763, 1842), (3840, 2603)


def solved(area, camera, size, light, crop=None):
    """A still from a solved photo. camera is its eye in the model's own x and y and in h, its yaw, pitch and roll, and its focal length."""
    (x, y, h), turn, focal = camera
    return {**views.photo((x, y, h - area.ground), *turn, focal, size, crop), "light": light, "exposure": -0.7}


def near(area, eye, target, light, view=60):
    place_ = lambda p: np.array([p[0], area.side * p[1], p[2] - area.ground])
    return {"eye": place_(eye), "target": place_(target), "view": view, "size": (1600, 900), "light": light, "exposure": -0.7}


VIEWS = {
    "02_g_airfield": (AREA_G, solved(AREA_G, ((147.92, -603.13, 149.34), (93.587, -9.694, 1.795), 7384.6), STATION, (240, 50), (0, 900, 2763, 1700))),
    "03_a_west": (AREA_A, solved(AREA_A, ((714.8, -978.1, 438.71), (135.192, -16.870, 0.082), 6783.7), AERIAL, (-20, 40), (2550, 1350, 3840, 2150))),
    "04_g_west": (AREA_G, solved(AREA_G, ((709.6, 983.2, 438.71), (225.192, -16.870, 0.082), 6783.7), AERIAL, (70, 40), (0, 1350, 1290, 2150))),
    "08_a_apron": (AREA_A, near(AREA_A, (150, 150, 10), (120, 20, 10), (100, 35))),
    "08_g_apron": (AREA_G, near(AREA_G, (110, 150, 8), (110, 20, 10), (-100, 35))),
    "09_a_root": (AREA_A, near(AREA_A, (*pier(230, 130), 45), (*pier(150, 60), 15), (100, 35))),
    "09_g_root": (AREA_G, near(AREA_G, (*pier(252, 130), 45), (*pier(142, 50), 15), (-100, 35))),
}


def render(paths, out, wanted):
    for name, (area, view) in VIEWS.items():
        if "all" in wanted or any(name.startswith(w) for w in wanted):
            views.clear_scene()
            views.load(paths[area.key])
            views.ground()
            views.settings(32)
            views.still(out / f"{name}.png", view, view["light"])


def arguments():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--terminal-1", type=Path, default=REPO / "scenery" / AIRPORT / "terminal-1.glb", help="Terminal 1's model, for gate 9")
    parser.add_argument("--install", action="store_true", help="put both GLBs and their entries into scenery/KSFO")
    parser.add_argument("--views", default="")
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLBs already in --out")
    parser.add_argument("--draft", action="store_true", help="end well though a measure fails, so that a builder sends the files back")
    parser.add_argument("--prove", action="store_true", help="build known faults and show that their gates fail")
    return parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])


def measured(paths, out, neighbours):
    """Measures both models, writes their measures and names those that failed."""
    failed = []
    for area in AREAS:
        report = measure_area(area, paths[area.key], neighbours)
        if area is AREAS[-1] and all(path.exists() for path in paths.values()):
            measure_manifest(report, paths, out)
        report.write(out / f"{area.key}_measures.json".replace("-", "_"))
        failed += [f"{area.key}: {row['measure']}" for row in report.failed]
    return failed


def install(paths, failed):
    if failed:
        raise SystemExit("not installed: a measure failed")
    for area in AREAS:
        manifest.install(REPO / "scenery" / AIRPORT, AIRPORT, paths[area.key], area.entry)


def main():
    wanted = arguments()
    out, here = wanted.out.resolve(), REPO / "scenery" / AIRPORT
    out.mkdir(parents=True, exist_ok=True)
    neighbours = {"international-terminal.glb": here / "international-terminal.glb", "terminal-1.glb": wanted.terminal_1.resolve()}
    if wanted.prove:
        prove(out, neighbours)
        return
    paths = {area.key: out / area.entry["modelFile"] for area in AREAS}
    for area in () if wanted.no_build else AREAS:
        write(area, paths[area.key])
    failed = measured(paths, out, neighbours)
    if wanted.views:
        render(paths, out, wanted.views.split(","))
    if wanted.install:
        install(paths, failed)
    if failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(failed))


if __name__ == "__main__":
    main()
