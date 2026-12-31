"""KSFO Terminal 2 with Boarding Area D: the terminal beside the tower, its pier with the folded roof between two drums, and the walkways round it.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    scripts/scenery/blender-job.ps1 scripts/scenery/ksfo/terminal_2.py --out .tmp/scenery/ksfo

    --out DIR      where the GLB, terminal_2_measures.json and any stills go
    --views a,b    also render these stills, or "all"
    --no-build     measure and render the GLB already in --out
    --install DIR  put the GLB and its entry into this airport folder, scenery/KSFO unless another is named, if every measure passes
    --draft        end well though a measure fails, so that a builder sends the files back
    --break X,Y    build it wrong on purpose, to see gates fail (BREAKS has the names)

How it is put together: all roofs lie side by side in one plan (Plan), which is cut into triangles once. A Mass is one roof with its rims, and
stands on the ground or hangs in the air (the walkways, the front edges of the folded roof). Over every triangle the plan knows which heights are
solid; a wall stands wherever two neighbours differ. So the whole building, plant, drums and walkways included, is one closed shape with no face
inside it, and no roof runs on under what stands on it.

A roof behind its rims is the highest of many flat strips (Side): each side of an outline has its own, as deep as its kind of edge asks, and where
two strips cross, the plan is cut along that line. Short sides and stubs therefore need no care.

Glass, closed panels, slots, louvres and doors stand in two tables, BANDS and FLUSH, which the walls and the gates read (dressing, glazing). The
open storeys (FEET) are cut out of the underside, and their columns and braces belong to the same closed shape: so no column has a head that could
lie hidden in what it carries. Only the dark floors are shapes of their own.

Before the kerb hang canopy, ledge and pavement slab (kerb), in the same plan, so that they join the walls without a seam.

Five pictures are drawn here: the glass with its bars and the letters behind the front pane (GLASS_STRIPS), the pale walls' panels, the kerb's
panels, one sheet with the drums' ribs, the folded roof's seams and the louvres' blades, and one with all light at night (draw_light). Each wall
finds its own place on them (placed). A place also tells which light a pane or a wall has: whole numbers added to it, or a shift inside its column of
the sheet, which the pictures by day do not notice. Each material's own scale and shift lead it from there to its light (LIGHT_PLACES, place_light).

Axes: metres, Z up. u is +X, along the kerb front at bearing 162.8, toward the tower, and v is +Y, out along the pier at bearing 72.8. All heights
are h, over 2.5 m elevation; place() turns u, v and h into the model's own numbers, and nothing else does.

Sources: "brief" is docs/modelling/briefs/ksfo-terminal-2.md, whose tables give the sizes. L is lidar, M a solved photo, N the aerial photo,
F estimated from a photo, D read in the running app, S chosen because no source shows it.
"""

import argparse
import json
import math
import shutil
import struct
import sys
import zlib
from collections import defaultdict
from itertools import combinations, pairwise
from pathlib import Path
from typing import NamedTuple

import bpy
import numpy as np
from mathutils import Matrix
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, measure, textures, views
from common.mesh import Solid, ground_shade, normalised, to_object

AXIS = 162.8  # bearing of +u (L)
AIRPORT, MODEL = "KSFO", "terminal-2.glb"
ENTRY = {  # brief, "The tower, built again in the same change"
    "id": "terminal-2", "modelFile": MODEL, "scale": 1,
    "position": {"lat": 37.6167091, "lon": -122.3830321, "height": 0, "rotation": AXIS},
    "replaces": [
        "way/60500080", "way/550704746", "way/550704747", "way/550704748", "way/550704743", "way/933656603", "way/933656604",
    ],
}  # fmt: skip
REMOVES = ["way/550704745"]  # the old tower's block, demolished: it stays away even where this model fails to load
BREAKS = "origin", "drums", "round", "sheet", "panels", "glow"

# ---------------------------------------------------------------- one rule for every point (brief)
ORIGIN = np.array([45.0, 63.0, 0.41])  # u and v of the model's zero, and the drawn ground there (D)
LOW = -4.59  # the skirt, 5 m under the model's zero
ELEVATION = 2.5  # of h 0


def place(u, v, h):
    """The model's own place of a point of the brief."""
    return np.array([u, v, h], float) - ORIGIN


def ground(u, v):
    """The height of the ground the app draws with flattening on (D, at 336 points)."""
    return 0.37 + 0.00072 * u + 0.00017 * v


# The ground drawn with terrain flattening off (D), h at every 20 m of u from -100 and of v from -60: floors lie over both grounds, or the satellite
# picture's white roof comes up through them.
ROUGH_START, ROUGH_STEP = (-100.0, -60.0), 20.0
ROUGH_GROUND = np.array([
    (0.19, 0.16, 0.28, 0.65, 0.88, 0.61, 0.76, 0.50, 0.12, 0.01, 0.12), (0.51, 0.39, 0.41, 0.44, 0.64, 0.83, 0.58, 0.36, 0.26, 0.47, 0.61),
    (0.86, 1.00, 0.95, 1.00, 1.29, 1.05, 0.72, 0.86, 0.76, 0.97, 0.78), (0.88, 0.96, 0.89, 1.20, 1.24, 1.03, 0.67, 0.74, 0.77, 0.75, 0.51),
    (0.36, 0.90, 0.96, 1.13, 1.08, 0.97, 0.67, 0.67, 0.86, 0.65, 0.12), (0.13, 0.55, 0.94, 0.98, 0.94, 0.83, 0.55, 0.51, 0.71, 0.35, -0.02),
    (0.23, 0.46, 0.85, 0.85, 0.78, 0.65, 0.51, 0.38, 0.46, 0.42, 0.05), (0.19, 0.42, 0.24, -0.05, 0.57, 0.48, 0.39, -0.07, 1.05, 0.56, 0.00),
    (0.34, -0.01, 0.38, 0.63, 0.46, 0.44, 0.43, 0.68, 0.47, 0.29, 0.16), (0.40, 0.13, 0.53, 0.60, 0.70, 0.68, 0.66, 0.55, 0.44, 0.41, 0.21),
    (0.49, 0.56, 0.64, 0.70, 0.44, 0.30, 0.12, 0.69, 0.60, 0.52, 0.38), (0.57, 0.65, 0.73, 0.80, -0.08, -0.03, 0.23, 0.78, 0.69, 0.63, 0.56),
    (0.59, 0.70, 0.79, 0.54, 0.65, 0.50, 0.68, 0.82, 0.80, 0.73, 0.66), (0.70, 0.79, 0.53, 1.01, 1.04, 0.90, 0.69, 0.15, 0.82, 0.76, 0.72),
    (0.77, 0.39, 0.53, 0.77, 0.71, 0.61, 0.10, 0.45, 0.26, 0.45, 0.75), (0.79, 0.12, 0.89, 0.45, 0.36, 0.22, 0.09, 0.49, 0.16, 0.02, 0.76),
    (0.80, 0.91, 0.28, 0.33, 0.02, -0.02, -0.16, 0.03, 0.05, 0.90, 0.70), (0.70, 0.78, 0.72, 0.69, 0.70, 0.65, 0.62, 0.68, 0.73, 0.70, 0.62),
])  # fmt: skip
ROUGH_OVER = 0.10  # a floor stands so much higher over it: between two of its places the ground is not known (S)


def floor_level(u, v, over):
    """The height of a dark floor that lies so far over the drawn ground, and a little over the rough ground that is drawn without flattening."""
    across, along_ = (np.clip((x - start) / ROUGH_STEP, 0, n - 1.001) for x, start, n in zip((u, v), ROUGH_START, ROUGH_GROUND.shape[::-1]))
    i, j = int(across), int(along_)
    part = np.outer((1 - along_ + j, along_ - j), (1 - across + i, across - i))
    return max(ground(u, v) + over, float((part * ROUGH_GROUND[j : j + 2, i : i + 2]).sum()) + ROUGH_OVER + 0.4 * over)


# ---------------------------------------------------------------- the two neighbours
class Neighbour(NamedTuple):
    """A model that stands beside this one: its zero here, the directions of its own x and y, the height of its zero, and its zero in its own plan."""

    zero: np.ndarray
    turn: np.ndarray
    height: float
    own: np.ndarray

    def here(self, x, y):
        """A place of its own plan in this one."""
        return tuple(self.zero + (np.array([x, y]) - self.own) @ self.turn)

    def there(self, u, v):
        return tuple((np.array([u, v]) - self.zero) @ self.turn.T + self.own)


def neighbour(name, elevation, own=(0.0, 0.0)):
    """The place of a model of this airport by its entry in the manifest. elevation is that of its zero, own is that zero in its script's plan."""
    models = json.loads((REPO / "scenery" / AIRPORT / "manifest.json").read_text(encoding="utf-8"))["models"]
    there, here = next(m["position"] for m in models if m["id"] == name), ENTRY["position"]
    lat, a, e2 = math.radians(here["lat"]), 6378137.0, 0.00669438
    bend = 1 - e2 * math.sin(lat) ** 2
    east = math.radians(there["lon"] - here["lon"]) * a / math.sqrt(bend) * math.cos(lat)
    north = math.radians(there["lat"] - here["lat"]) * a * (1 - e2) / bend**1.5
    way = lambda bearing: np.array([math.sin(math.radians(bearing)), math.cos(math.radians(bearing))])
    axes = np.array([way(AXIS), way(AXIS - 90)])
    turn = np.array([axes @ way(there["rotation"]), axes @ way(there["rotation"] - 90)])
    return Neighbour(ORIGIN[:2] + axes @ (east, north), turn, elevation - ELEVATION, np.array(own))


TOWER = neighbour("tower", 2.95)  # the drawn ground under it (D)
TERMINAL_1 = neighbour("terminal-1", 2.99, (110.0, 110.0))  # its script's ORIGIN: h 0.39 over 2.6 m
TOWER_NORTH, TOWER_EAST, TOWER_GAP = 19.70, ((11.9, 19.7), (12.8, -30.9)), 0.02  # the base building's walls, in the tower's own X and Y


def by_north_wall(u, v):
    """The place 0.02 m before the north wall of the tower's base that is nearest to a place of the brief."""
    return TOWER.here(TOWER.there(u, v)[0], TOWER_NORTH + TOWER_GAP)


def by_east_wall(u, v):
    a, b = (np.array(p) for p in TOWER_EAST)
    way = normalised(b - a)
    out = np.array([-way[1], way[0]])
    return TOWER.here(*(a + (np.array(TOWER.there(u, v)) - a) @ way * way + TOWER_GAP * out))


def by_terminal_1(u, v, line):
    """The place on a line of Terminal 1's own u that is nearest to a place of the brief."""
    return TERMINAL_1.here(line, TERMINAL_1.there(u, v)[1])


# ---------------------------------------------------------------- roof edges (brief, "Kinds of roof edge")
RIM_WIDE, BROAD_WIDE = 0.40, 0.62  # a rim's width, plain and broad
UPRIGHT_AT, FALL_AT = 0.70, 0.75  # where the deck behind an upright edge begins, and a long fall
FALL, FALL_ASLANT = 0.07, 0.12  # a long fall's slope; the second one still falls by 0.06 along a sight 60 degrees off the wall's own way (S)
FALL_OVER, FALL_UNDER = 0.49, 0.12  # how far over the deck a long fall begins, and at least so far under the rim
RIM_FALLS = {  # the rim's own fall inward
    "A": 0.02,  # upright
    "B": 0.02,  # upright and broad, before a deck that is not level: behind a narrow rim that deck would begin nearer than 0.6 m (S)
    # At 0.02 a rim falls by 3 degrees and is a dotted line for an eye that looks down by 3: from 60 m up at 1 km (Terminal 1, seen in the app)
    "C": 0.04,  # a long fall
    "S": 0.02,  # the same where the cab looks across it: at 0.04 half of the rim's height on the screen would be lost
    "E": 0.04,  # a long fall under a wall that the runway sees slantwise
    "T": 0.01,  # the terraces' edge, as wide as the rail on it
}
KERB_EDGE = (0.0, 14.05), (3.0, 13.45), (3.5, 12.65)  # kind K: distance from the face and height (L)

# ---------------------------------------------------------------- terminal (brief, "Masses": L)
MIRROR = 0.4  # the side roofs are mirrored about this u
RECESS_U, KERB_V = 41.3, 0.35  # the recess with panes, slate and shops: from -u to u; its back (brief, "Kerb front": M)
PARAPET = [
    (-46.4, -0.1), (-RECESS_U, -0.1), (-RECESS_U, KERB_V), (RECESS_U, KERB_V), (RECESS_U, -0.1), (47.25, -0.1), (49.3, 5.4), (47.5, 5.95),
    (45.8, 1.8), (-45.2, 1.8), (-46.6, 5.95), (-48.55, 5.7),
]  # fmt: skip
PARAPET_TOP, PARAPET_V = 21.48, -0.1
PARAPET_FALL = 0.10 / 1.9  # toward the airfield: with 0.02 its top was half a pixel high from the runway and broke into dots (S)
HALL = [(-38.4, 1.8), (39.0, 1.8), (24.4, 36.8), (-23.9, 36.8)]
HALL_RIM, HALL_TROUGH = 21.30, ((2.5, 20.75), (19.0, 19.96), (24.0, 19.96), (36.5, 20.60))  # v and height
SIDE_ROOF, SIDE_RIM = [(38.0, 1.8), (47.7, 1.8), (55.95, 21.6), (29.0, 21.6)], 14.95  # it runs on under the front hall
SIDE_RIDGE = (1.8, 14.38), (11.0, 14.65), (21.6, 14.38)
YARD_RIM, YARD_WHITE = 11.55, 37.2  # from this v on the roof is white (N)
YARD_SOUTH, YARD_SOUTH_DECK = [  # its back runs on under front hall and airfield block; a dot marks the start of a side with a rim
    (22.0, 40.0), (29.0, 21.6), (55.95, 21.6), (59.9, 31.0), (63.2, 37.4), (66.0, 37.4, "."), (74.1, 57.65, "."), (63.6, 62.0, "."),
    (50.8, 62.0, "."), (49.2, 63.3, "."), (38.3, 63.1), (36.0, 60.0),
], 10.40  # fmt: skip
YARD_NORTH, YARD_NORTH_DECK = [
    (-22.0, 40.0), (-28.0, 21.7), (-55.25, 21.7), (-59.0, 31.0), (-61.0, 37.6), (-65.9, 37.6, "."), (-73.3, 57.7, "."), (-62.7, 62.2, "."),
    (-50.2, 62.4, "."), (-37.6, 63.4), (-36.0, 60.0),
], 10.30  # fmt: skip
BLOCK = [
    (-35.0, 36.8), (-23.5, 36.8), (24.0, 36.8), (31.0, 36.8), (31.0, 42.2), (52.35, 42.2), (46.2, 57.5), (38.3, 57.5), (38.3, 63.1), (-37.6, 63.1),
    (-37.6, 57.5), (-45.4, 57.5), (-51.6, 42.2), (-35.0, 42.2),
]  # fmt: skip
BLOCK_KINDS = "A-AACBCBCBCBCA"  # one for each side: none where the front hall stands. At v 42.2 an upright edge was a dotted line from the runway (D)
BLOCK_RIM, BLOCK_DECK = 20.12, 19.67
TERRACES, TERRACE_DECK = (((44.0, 57.55), (42.2, 56.45)), ((-56.85, -43.0), (42.2, 56.45))), 14.90
TERRACE_KINDS = "TTT-", "T-TT"  # one for each side, from the one at v 42.2: none where the block stands
TERRACE_FALL = 0.62, 0.040, 14.60  # its deck begins so far behind the edge and falls by so much a metre to this height (S)
SLANT_AT_FRONT = 46.6  # u at which a terrace's front meets the block's slanting end wall
UPRIGHT, UPRIGHT_TOP, UPRIGHT_EVERY = 0.12, 17.95, (1.45, 1.60)  # width of uprights and rails; one every so many metres on outer side and front (M)

# ---------------------------------------------------------------- Boarding Area D (brief, "Masses": L)
PIER_RIM, PIER_DECK = 10.87, 10.00
PIER = [  # the first two lie under the airfield block; each side's kind: S where the cab looks across the rim, B at stubs' sides
    (-30.0, 60.0, "-"), (30.0, 60.0, "-"), (35.3, 63.1, "C"), (35.5, 109.7, "C"), (21.44, 133.9, "C"), (21.44, 140.0, "C"), (26.0, 140.0, "C"),
    (26.0, 146.5, "C"), (21.44, 146.5, "S"), (21.43, 178.3, "S"), (34.1, 191.0, "S"), (38.9, 187.3, "S"), (43.5, 191.9, "C"), (38.8, 195.7, "S"),
    (55.1, 212.1, "S"), (59.1, 207.5, "S"), (64.2, 212.6, "C"), (59.3, 216.5, "S"), (74.0, 230.8, "S"), (78.2, 226.5, "S"), (88.0, 236.5, "C"),
    (61.0, 263.6, "C"), (49.1, 263.7, "C"), (27.4, 259.7, "B"), (26.9, 265.7, "C"), (20.6, 264.5, "B"), (21.1, 258.1, "C"), (-18.75, 258.3, "C"),
    (-30.0, 260.3, "B"), (-29.55, 266.6, "C"), (-35.8, 267.1, "B"), (-36.6, 261.5, "C"), (-48.85, 263.7, "C"), (-60.3, 263.6, "E"),
    (-87.3, 236.5, "C"), (-72.2, 221.4, "B"), (-67.85, 225.75, "C"), (-51.7, 209.6, "C"), (-56.4, 205.3, "C"), (-51.7, 201.1, "C"),
    (-47.0, 204.8, "C"), (-21.9, 179.6, "C"), (-21.9, 146.6, "C"), (-27.9, 146.6, "C"), (-27.9, 140.1, "C"), (-21.9, 140.1, "C"),
    (-21.9, 132.2, "C"), (-34.8, 109.7, "C"), (-34.8, 63.2, "-"),
]  # fmt: skip
BOX_SIDES, BOX_SIDES_RIM, BOX_SIDES_DECK = [(-17.6, 72.3), (18.35, 72.3), (18.3, 118.0), (-17.55, 118.0)], 13.90, 12.55
BOX_MIDDLE, BOX_MIDDLE_RIM, BOX_MIDDLE_DECK = [(-9.0, 72.3), (9.8, 72.3), (9.8, 118.0), (-9.0, 118.0)], 16.80, 15.80
BOX_END, BOX_END_RIM, BOX_END_DECK = [(-17.55, 118.0), (18.3, 118.0), (18.15, 140.4), (-17.5, 140.3)], 16.80, 16.40
SMALL_BOX, SMALL_BOX_RIM, SMALL_BOX_DECK = [(-9.3, 165.6), (10.1, 165.6), (10.0, 182.7), (-9.3, 182.7)], 15.95, 15.55
SMALL_LINK, SMALL_LINK_TOP = ((-2.5, 3.0), (182.0, 188.5)), 13.15  # it ends under the folded roof
# The brief has the turned box as one; in the scan its last 2.2 m toward the folded roof lie 2.5 m lower (L)
TURNED_BOX, TURNED_BOX_RIM, TURNED_BOX_DECK = [(-19.7, 181.5), (-13.89, 187.15), (-20.99, 194.01), (-26.45, 188.2)], 16.35, 15.95
TURNED_LOW, TURNED_LOW_TOP = [(-14.6, 186.46), (-12.3, 188.7), (-19.5, 195.6), (-21.66, 193.3)], 13.42  # it runs on under the higher part

# The folded roof (brief: L 0.05 m). Its outer slopes run on behind the ridge to the edge that the scan shows, from u 16.5, v 197 to u 35.5, v 218
SHEET = [(-6.0, 187.5), (7.0, 187.5), (16.0, 197.0), (16.0, 219.0), (14.7, 231.2), (-13.9, 231.2), (-15.3, 219.0), (-15.3, 197.0)]
SHEET_FOLDS = (187.5, 13.65), (198.0, 16.45), (218.8, 18.50), (231.2, 15.75)
WING_FOLDS = (197.0, 12.50), (212.0, 14.75), (218.0, 15.45), (229.2, 13.70)
WING_FOLD_U, WING_EDGE = (16.5, 26.14, 30.0, 28.0), ((35.5, 218.0, 13.5), (32.0, 226.0, 13.3))  # the fold's u at each of these v; the outer edge
WING_INNER = 11.0  # its inner end lies under the middle sheet
WING_FRONT_INNER = {1: 13.90, -1: 13.05}  # the inner end of its front edge, south and north: the front glass is seen whole (M, both frames)
OVERHANG, UPRIGHT_EDGE, UNDER_RISES = 2.0, 1.25, 0.05  # glass behind the edge at the sides (M); the edge's depth (M); the underside's rise inward
# The front glass (M): film frames 2:36 and 2:56, taken 112 m apart, laid on the roof's edge at v 231.2. Its end posts move by 2.71 and 2.61 m between
# them, so it stands 3.82 and 3.67 m behind; the brief's 2.0 was an estimate. Both frames put its ends within 0.05 m of each other.
FRONT_GLASS_V, FRONT_GLASS_U = 231.2 - 3.75, (12.40, -11.60)
SIDE_EDGE = 0.95  # the depth of the middle sheet's edge along its slope, from the ridge back (M: 77 pixels of 9 a photo pixel in stills 3 and 4)
STEP_GLASS_FROM = 199.0  # v at which the glass in the step under the middle sheet runs out to nothing (M)
FOLD_BAR = 1.75  # metres from bar to bar in the glass under the folded roof's sides (M)
FRONT_PANES, FRONT_FOOT, FRONT_HEAD = 14, 10.0, 14.70  # panes of the front glass (M: 1.71 m wide); the heights its picture shows
FRONT_LEVELS = (12.80, range(14)), (13.77, (0, 2, 6, 8, 11, 13))  # level bars: height, and the panes that have one, from the south (M, both frames)

# Drums (L 0.05 m; louvres M)
DRUMS, DRUM_PIECES = ((46.7, 223.0), (-46.15, 223.0)), 72
DRUM_RINGS = (10.85, 16.15), (10.45, 16.13), (9.90, 15.95), (0.0, 15.45)  # radius and height; kind D. A steeper cone would draw dashes for the cab
DRUM_LOUVRES = 46.0, 134.5  # degrees from +u toward +v: the middle of each group of four
LOUVRE_WIDE, LOUVRE_POST, LOUVRE_H = 1.35, 0.20, (11.30, 14.15)
LOUVRE_TONE = 0.70  # with its blades 0.6 of the drum's light (M); the boxes' louvres have the same look: 0.34 of their wall, the drum's 0.33 (M)
COPING, COPING_INNER = "#C3C5C6", DRUM_RINGS[2][0]  # M, still 5: a pale coping all round both drums, from the rim down to the cone

# ---------------------------------------------------------------- wings, courts, low roofs (brief, "Masses": L)
WING_SOUTH = [(45.2, -1.85, "K"), (*by_north_wall(77.70, -34.45), "B"), (*by_north_wall(95.0, -17.26), "-"), (78.85, -0.63, "C"),
              (56.45, 21.94, "-"), (50.0, 15.0, "-"), (46.0, 1.0, "-")]  # fmt: skip
WING_NORTH = [(-45.2, -1.85, "-"), (-46.0, 1.0, "-"), (-50.0, 15.0, "-"), (-54.85, 22.3, "C"), (-98.9, -22.3, "-"), (-82.25, -38.95, "K")]
WING_RIM, WING_DECK = 12.75, (KERB_EDGE[-1], (23.0, 12.40))  # distance from the kerb face, and height
STRIP_HIGH, STRIP_HIGH_RIM, STRIP_HIGH_DECK = [
    by_north_wall(94.05, -18.20), by_north_wall(99.94, -12.35), (82.90, 4.80), (77.02, -1.05)], 15.70, 15.45  # fmt: skip
PIECE_HIGH, PIECE_HIGH_RIM, PIECE_HIGH_DECK = [(-66.6, 8.3), (-54.4, 20.7), (-60.9, 36.2), (-77.65, 19.65)], 15.30, 15.08
COURT_SOUTH, COURT_SOUTH_RIM, COURT_SOUTH_DECK = [  # its inner sides run on under wing, strip and yard
    (77.0, -1.0, "-"), (82.6, 4.5, "C"), (63.1, 24.75, "C"), (61.3, 31.5, "C"), (59.9, 31.0, "-"), (57.0, 26.0, "-"), (55.0, 20.0, "-"),
], 11.00, 9.25  # fmt: skip
COURT_NORTH, COURT_NORTH_RIM, COURT_NORTH_DECK = [
    (-66.0, 9.0, "-"), (-77.0, 19.8, "-"), (-78.2, 20.4, "E"), (-109.9, -11.3, "-"), (-98.9, -22.3, "-"), (-97.0, -22.0, "-"),
], 10.90, 9.30  # fmt: skip
LOW_SOUTH, LOW_SOUTH_RIM, LOW_SOUTH_DECK = [  # it runs on a little under high strip, strip, walkway and court
    (*by_north_wall(98.90, -13.39), "-"), (*by_east_wall(*by_north_wall(103.42, -8.90)), "-"), (*by_east_wall(107.80, -13.10), "-"),
    (112.2, -8.9, "-"), (103.5, 0.03, "A"), (100.63, -2.83, "A"), (68.2, 29.8, "A"), (63.1, 24.75, "-"), (62.5, 23.8, "-"), (81.5, 4.0, "-"),
], 5.60, 5.20  # fmt: skip
LOW_CORNERS, LOW_CORNERS_TOP = (((50.8, 75.0), (62.0, 66.5)), ((-63.5, -50.0), (61.8, 66.5))), 5.25

# ---------------------------------------------------------------- walkway and corridors (brief: L 0.4 m; heights M)
OPEN_BELOW, SOFFIT_RISE, SOFFIT_REACH = 4.45, 0.10, 1.50  # the underside rises by so much within this distance of the outer walls
WALK_RIM, WALK_DECK = 10.50, 10.03
WALKWAY = [  # both ends run on 0.3 m into strip and pier; "." marks the start of a side the airfield sees
    (111.63, -8.87), (115.71, -4.82, "."), (92.71, 18.34, "."), (92.2, 24.0, "."), (95.5, 27.7, "."), (88.0, 35.6, "."), (80.4, 65.0, "."),
    (35.2, 78.55), (35.2, 72.05), (76.7, 61.1), (83.6, 31.1), (79.7, 26.5), (86.7, 19.5), (86.9, 16.0),
]  # fmt: skip
STRIP = [by_east_wall(107.31, -12.65), (115.52, -4.45), (141.20, -30.32), by_east_wall(133.45, -38.02)]
STRIP_RIM, STRIP_DECK, STRIP_OPEN = 15.40, 14.95, 31.0  # metres from its corner at 141.20, -30.32: from here on it is open below
LOW_END_TOP, LOW_END_U = 10.55, (-48.55, -49.05)  # Terminal 1's own u: over the end of its low roof at -48.70, and 0.05 m before its raised block
LOW_END = [
    by_east_wall(133.0, -37.6), (140.8, -29.95), (141.20, -30.32), by_terminal_1(151.38, -31.65, LOW_END_U[1]),
    by_terminal_1(146.93, -36.08, LOW_END_U[1]), by_terminal_1(146.40, -37.35, LOW_END_U[0]),
    by_terminal_1(*by_east_wall(139.64, -44.07), LOW_END_U[0]),
]  # fmt: skip
LINK, LINK_RIM, LINK_DECK = [
    (-50.2, 61.5), (-34.0, 61.5), (-34.0, 83.2), (-37.3, 83.2, "."), (-50.2, 66.3, "."),
], 10.75, 10.20  # fmt: skip
CORRIDOR_RIM = 10.60
CORRIDOR = [  # its end leans on the low corner, and from u -74.5 on its inner side on the high piece, as in the scan
    (-65.0, 38.0), (-67.5, 44.6, "."), (-70.4, 44.6, "."), (-89.9, 19.8, "."), (-117.0, -4.2), (-109.7, -11.5), (-78.3, 20.0), (-76.5, 20.0),
    (-74.5, 22.2), (-74.5, 24.35), (-63.2, 37.0), (-62.7, 37.8),
]  # fmt: skip

# ---------------------------------------------------------------- before the kerb (brief, "Kerb front")
PANEL_FOOT, KERB_BAYS = 15.80, 24  # where the recess ends upward (M)
KERB_BAY, KERB_ROWS = 2 * RECESS_U / KERB_BAYS, (8.95, 10.0, 11.3, 12.6, 13.90)  # 3.44 m; foot and head of the four rows of panes (M, 0.15 m)
LEDGE_V, LEDGE_TOP = (-0.95, -0.10), (16.03, 16.05)  # L; its top falls outward (S)
CANOPY_U, CANOPY_V = ((-46.0, -4.9), (3.6, 46.0)), (-6.3, -0.95)  # L: the map's station bridge passes between the two parts
CANOPY_TOP, CANOPY_THICK = (8.98, 8.75), 0.12  # at the outer edge and toward the wall (L)
ARM_WIDE, ARM_HIGH = 0.20, 0.25  # under every second joint of the panes (S)
ARMS = [u for u in -RECESS_U + KERB_BAY * np.arange(1, KERB_BAYS, 2) if not -4.9 < u < 3.6]
SHOP_ROW, SHOP_BAY, SHOP_DEEP, PANE_DEEP = (5.05, 8.75), KERB_BAY / 2, 0.25, 0.05  # S; how far glass stands behind the recess's back
SHOP_DOORS, SHOP_DOOR_WIDE, SHOP_DOOR_TOP = (-30.0, -12.0, 12.0, 30.0), 3.40, 8.40  # S
SLAB_TOP, SLAB_THICK, SLAB_FRONT, SLAB_BESIDE = 5.05, 0.90, -8.0, 5.0  # its top L; its outer edge: v along the front, metres before the wings (S)
DARK_FRONT, DARK_BESIDE = -2.0, 2.0  # the dark wall under it (S)
KERB_COLUMN, KERB_COLUMN_BEHIND, KERB_COLUMN_EVERY = 0.80, 0.60, 10.0  # S; behind the slab's outer edge
KERB_SHORT = 0.10  # so far before the wings' ends all of it stops: nearly in line with an end wall it would leave slivers (S)
WING_ROWS, WING_SHOP = (9.50, 13.20), (5.05, 8.70)  # glass and shop glass; slate between them, the kerb's panel over them (S)
WING_KERBS = (WING_NORTH[5][:2], WING_NORTH[0][:2]), (WING_SOUTH[0][:2], WING_SOUTH[1][:2])  # each with the building to its left
CANOPY_BESIDE = 1.30  # so far from the front the wings' glass begins: before that the canopy meets their wall (S)

# The name in the slate band (M, photo of 2 June 2025, made level with the band's joints): eight letters of a tight, bold grotesque, and a disc in
# which the 2 is cut out. letter_shapes has the outlines, in parts of the capitals' height; the gaps from each letter to the next are in the same.
NAME, NAME_START, NAME_FOOT, NAME_HIGH, NAME_PROUD = "Terminal", 31.7, 14.36, 1.21, 0.15
NAME_GAPS = -0.04, 0.13, 0.10, 0.18, 0.17, 0.17, 0.15  # the e stands under the T's arm
NAME_DISC, NAME_DISC_AT, NAME_DIGIT_ASIDE = 0.85, (39.85, 14.89), -0.02  # radius, middle; how far beside it the 2 has its own
LETTER_TURN = 15.0  # degrees from one corner of a letter's curve to the next: 4 mm from the true curve at most

# ---------------------------------------------------------------- plant (brief, "Plant": L)
PLANT_FALL = 0.05
PLANT = (  # middle u and v, size along u and v, turn, top
    (21.9, 40.2, 6.3, 6.8, 0, 23.35), (28.0, 40.0, 5.6, 5.6, 0, 21.40), (-33.0, 57.7, 8.9, 4.9, 0, 21.48), (-25.6, 40.1, 5.8, 4.2, 0, 21.45),
    (-8.6, 39.6, 4.0, 3.2, 0, 21.45), (8.9, 39.6, 4.0, 3.2, 0, 21.45), (-6.6, 31.1, 6.3, 7.8, 0, 22.08), (7.2, 31.1, 6.3, 7.8, 0, 22.08),
    (42.0, 4.2, 8.0, 2.0, 0, 16.80), (-41.8, 4.4, 8.0, 2.0, 0, 16.80), (52.2, 25.7, 5.0, 5.0, 0, 12.05), (-54.0, 26.5, 5.0, 5.0, 0, 12.05),
    (32.0, 238.9, 4.6, 4.6, 0, 10.98), (-24.2, 233.2, 4.5, 2.5, 0, 11.00), (-11.4, 247.9, 3.9, 3.9, 0, 11.44), (33.5, 204.9, 6.6, 4.7, 45, 11.70),
)  # fmt: skip
DOMES, DOME_PIECES = ((0.5, 80.8), (0.4, 99.1), (-2.0, 113.6)), 12
DOME_RADIUS, DOME_CURB = 0.90, 16.40  # so that it ends at 17.30


# ---------------------------------------------------------------- places in the walls (brief, "Walls: the bands" and the parts after it)
SUNK, SILL_FALL, HEAD_RISE = 0.20, 0.05, 0.030  # how far glass stands behind its wall; how much its sill falls outward
# and its head rises inward, so that no eye that looks up at it by less than 8 degrees sees it: falling, as at Terminal 1, or nearly level, it was
# a sliver under a pixel high and a row of dots from the air and from the taxiway (D)
END_POST, NARROW = 0.90, 1.20  # panel left at the end of a wall, where the glass does not go on round the corner; a narrower pane is not built (S)
TURN_REACH = 0.60  # so near to such a corner a pane's own corners move toward the one it shares, so that a cut in the wall there does no harm
BAR_EVERY, STRIP_BAR = 1.73, 6.20  # metres from bar to bar, on the picture (M)


class Band(NamedTuple):
    """The glass of one straight wall, but for its closed stretches, in metres from the first corner. The building lies to the left of the line."""

    line: tuple
    row: tuple
    closed: tuple = ()
    strip: str = "head"  # its strip of the glass picture
    posts: float = 0.0  # one post every so many metres, or none
    bar: float = BAR_EVERY
    deep: float = SUNK
    take: tuple = (0.0, 1.0)  # the part of the strip's height that it shows

    @property
    def length(self):
        return math.dist(*self.line)

    @property
    def way(self):
        return normalised(np.subtract(self.line[1], self.line[0]))

    @property
    def inward(self):
        return np.array([-self.way[1], self.way[0]])


class Flush(NamedTuple):
    """A part of a wall that looks different and lies level with it: from and to in metres from the wall's first corner, foot and head."""

    line: tuple
    reach: tuple
    row: tuple
    look: str  # its name in FLUSH_LOOKS


HEAD_ROW, PIER_ROW, BLOCK_ROW, DARK_ROW = (4.95, 8.55), (5.60, 7.20), (15.80, 18.90), (11.60, 13.60)
WALK_ROW, BAY_ROW, BAY_FRAME = (6.45, 8.60), (5.95, 9.45), 0.35  # the square bay's frame is so wide
LINK_ROW, CORRIDOR_ROW, STRIP_ROWS = (5.05, 8.45), (5.20, 8.70), ((6.60, 8.75), (11.00, 14.35))
WALK_POSTS, CORRIDOR_POSTS, LINK_POST, POST_WIDE = 7.80, 9.50, 14.0, 0.25  # the link has one post, over its one column (M, still 5)
WALK_END = 0.95  # panel at the walkway's ends, of which 0.3 m lie in the pier and the strip
CORRIDOR_START = 1.60  # its first metre lies in the low corner, whose wall it meets at a slant
TERRACE_ROW, TERRACE_GLASS, WOOD_WIDE = (11.60, 13.40), (14.95, 18.60), 5.0
SLANT_LONG, BESIDE_EDGE = (16.490, 16.508), 1.85  # the block's end walls, south and north; panel left on them out to the terrace's white edge
RETURN_ROW = (11.60, 19.90)
SOUTH_TIP_CLOSED, NORTH_TIP_CLOSED = ((3.9, 6.4), (31.1, 33.7)), ((2.9, 5.3), (26.8, 29.3))
HEAD_BANDS = (
    Band(((61.0, 263.6), (49.1, 263.7)), HEAD_ROW), Band(((49.1, 263.7), (27.4, 259.7)), HEAD_ROW),
    Band(((21.1, 258.1), (-18.75, 258.3)), HEAD_ROW, ((15.4, 17.9),)), Band(((-36.6, 261.5), (-48.85, 263.7)), HEAD_ROW, ((0, 0.3),)),
    Band(((-48.85, 263.7), (-60.3, 263.6)), HEAD_ROW), Band(((-87.3, 236.5), (-72.2, 221.4)), HEAD_ROW, ((16.8, 21.35),)),
    Band(((-67.85, 225.75), (-51.7, 209.6)), HEAD_ROW, ((0, 2.5), (20.34, 22.84))), Band(((-47.0, 204.8), (-21.9, 179.6)), HEAD_ROW, ((0, 10.3),)),
    Band(((21.43, 178.3), (34.1, 191.0)), HEAD_ROW), Band(((38.8, 195.7), (55.1, 212.1)), HEAD_ROW, ((0, 2.5), (20.62, 23.12))),
    Band(((59.3, 216.5), (74.0, 230.8)), HEAD_ROW, ((0, 2.5), (18.0, 20.5))), Band(((78.2, 226.5), (88.0, 236.5)), HEAD_ROW, ((0, 2.5),)),
)  # fmt: skip
TIP_LINES = ((88.0, 236.5), (61.0, 263.6)), ((-60.3, 263.6), (-87.3, 236.5))  # the two tips' fronts, south and north
PIER_BANDS = tuple(Band(line, PIER_ROW, shut, "pier") for line, shut in (
    (((35.3, 63.1), (35.5, 109.7)), ((0, 22.3),)), (((35.5, 109.7), (21.44, 133.9)), ((23.48, 27.98),)), (((21.44, 133.9), (21.44, 140.0)), ()),
    (((21.44, 146.5), (21.43, 178.3)), ()), (((-21.9, 179.6), (-21.9, 146.6)), ()), (((-21.9, 140.1), (-21.9, 132.2)), ()),
    (((-21.9, 132.2), (-34.8, 109.7)), ((0, 4.5),)), (((-34.8, 109.7), (-34.8, 63.2)), ((24.3, 46.5),)),
))  # fmt: skip
BLOCK_BANDS = (
    Band(((38.3, 63.1), (-37.6, 63.1)), DARK_ROW, (), "pier"), Band(((38.3, 63.1), (-37.6, 63.1)), BLOCK_ROW, (), "block"),
    Band(((38.3, 57.5), (38.3, 63.1)), RETURN_ROW, (), "pier"), Band(((-37.6, 63.1), (-37.6, 57.5)), RETURN_ROW, (), "pier"),
    # the terraces' glass rooms, their last metres toward v 42 of wood; then the dark strips under the decks
    Band(((52.35, 42.2), (46.2, 57.5)), TERRACE_GLASS, ((0, WOOD_WIDE), (SLANT_LONG[0] - BESIDE_EDGE, SLANT_LONG[0])), "pier"),
    Band(((-45.4, 57.5), (-51.6, 42.2)), TERRACE_GLASS, ((0, BESIDE_EDGE), (SLANT_LONG[1] - WOOD_WIDE, SLANT_LONG[1])), "pier"),
    Band(((57.55, 42.2), (57.55, 56.45)), TERRACE_ROW, (), "pier"), Band(((57.55, 56.45), (46.622, 56.45)), TERRACE_ROW, ((0, END_POST),), "pier"),
    Band(((-45.825, 56.45), (-56.85, 56.45)), TERRACE_ROW, (), "pier"),
    Band(((-56.85, 56.45), (-56.85, 42.2)), TERRACE_ROW, ((0, END_POST),), "pier"),
)  # fmt: skip


def along(outline, first, last):
    """The walls of an outline from one of its corners to another."""
    return [tuple(tuple(p[:2]) for p in pair) for pair in pairwise(outline[first : last + 1])]


def walkway_bands():
    """The walkway's glass on both sides, the strip's two storeys, the low end, link and corridor, on the lines of their own outlines."""
    outer, inner = along(WALKWAY, 1, 7), [*along([*WALKWAY, WALKWAY[0]], 8, 14)]
    shut = lambda line, ends: tuple((0, WALK_END) if k == 0 else (math.dist(*line) - WALK_END, math.dist(*line)) for k in ends)
    for walls in (outer, inner):
        for k, line in enumerate(walls):
            if walls is outer and k == 3:  # the square bay
                yield Band(line, BAY_ROW, ((0, BAY_FRAME), (math.dist(*line) - BAY_FRAME, math.dist(*line))), "walkway", 0.0, WALK_POSTS)
                continue
            ends = [e for e, at in ((0, 0), (1, len(walls) - 1)) if k == at]
            yield Band(line, WALK_ROW, shut(line, ends), "walkway", WALK_POSTS, WALK_POSTS)
    for row in STRIP_ROWS:
        yield Band((STRIP[2], STRIP[1]), row, (), "walkway", 0.0, STRIP_BAR)
    yield Band((LOW_END[3], LOW_END[2]), WALK_ROW, (), "walkway", WALK_POSTS, WALK_POSTS)
    yield Band(along(LINK, 3, 4)[0], LINK_ROW, (), "walkway", LINK_POST, CORRIDOR_POSTS)
    for k, line in enumerate(along(CORRIDOR, 1, 4)):
        ends = {0: ((0, CORRIDOR_START),), 2: shut(line, [1])}.get(k, ())
        yield Band(line, CORRIDOR_ROW, ends, "walkway", CORRIDOR_POSTS, CORRIDOR_POSTS)


KERB_FRONT = (-RECESS_U, KERB_V), (RECESS_U, KERB_V)


def around(places, half):
    """Stretches of a wall round places along it."""
    return tuple((x - half, x + half) for x in places)


def kerb_bands():
    """The glass of the kerb side: the four rows of panes and the shops in the recess, and the wings' two rows."""
    long = math.dist(*KERB_FRONT)
    ends = (0, 0), (long, long)  # the panes reach right to the recess's sides
    yield Band(KERB_FRONT, (KERB_ROWS[0], KERB_ROWS[-1]), ends, "kerb", 0.0, KERB_BAY, PANE_DEEP)
    shut = *ends, *around([u + RECESS_U for u in SHOP_DOORS], SHOP_DOOR_WIDE / 2), *around([u + RECESS_U for u in ARMS], ARM_WIDE)
    yield Band(KERB_FRONT, SHOP_ROW, shut, "shop", 0.0, SHOP_BAY, SHOP_DEEP)
    for line, inner in zip(WING_KERBS, (1, 0)):
        shut = sorted((abs(inner * math.dist(*line) - x) for x in (0, CANOPY_BESIDE)))
        yield Band(line, WING_ROWS, (tuple(shut),), "kerb", 0.0, KERB_BAY, SUNK, (0.21, 1.0))  # three of the four rows
        yield Band(line, WING_SHOP, (tuple(shut),), "shop", 0.0, SHOP_BAY)


BANDS = (*(Band(line, HEAD_ROW, shut) for line, shut in zip(TIP_LINES, (SOUTH_TIP_CLOSED, NORTH_TIP_CLOSED))), *HEAD_BANDS, *PIER_BANDS, *BLOCK_BANDS,
         *walkway_bands(), *kerb_bands())  # fmt: skip
STUBS = (26.0, 140.0), (38.9, 187.3), (59.1, 207.5), (26.9, 265.7), (-29.55, 266.6), (-56.4, 205.3), (-27.9, 146.6)  # first corner of each end
DOOR = 2.40, (4.55, 7.15)  # width (brief) and heights (M: the bridges' tunnels at gates D7 and D9 in still 3)
STRIP_OPENINGS, STRIP_OPENING_TOP = ((2.5, 6.5), (17.0, 21.0)), 4.60  # 4.2 m over the ground (M)
SIDE_BOX = ((-17.6, 72.3), (-17.55, 118.0)), ((18.35, 72.3), (18.3, 118.0))
MIDDLE_BOX = ((-9.0, 72.3), (-9.0, 118.0)), ((9.8, 72.3), (9.8, 118.0))
BAY_LINE = WALKWAY[4][:2], WALKWAY[5][:2]


def blunt_ends():
    """The end wall of each stub."""
    corners = [p[:2] for p in PIER]
    return [(p, corners[corners.index(p) + 1]) for p in STUBS]


def kerb_flush():
    """What the kerb side's walls show between their glass: slate, dark doors, and the kerb's own panel over the wings' glass."""
    long, (joint, slate) = math.dist(*KERB_FRONT), (15.20, KERB_ROWS[-1])  # its one level joint (M)
    for row, look in (((LOW, slate), "slate"), ((slate, joint), "tall slate"), ((joint, PANEL_FOOT), "slate")):
        yield Flush(KERB_FRONT, (0, long), row, look)
    for reach in around([u + RECESS_U for u in SHOP_DOORS], SHOP_DOOR_WIDE / 2):
        yield Flush(KERB_FRONT, reach, (SLAB_TOP, SHOP_DOOR_TOP), "opening")
    for line in WING_KERBS:
        yield Flush(line, (0, math.dist(*line)), (LOW, KERB_EDGE[0][1]), "kerb panel")
        yield Flush(line, (0, math.dist(*line)), (WING_SHOP[1], WING_ROWS[0]), "slate")


FLUSH = (
    Flush(SIDE_BOX[0], (2.7, 42.2), (11.20, 11.90), "slot"), Flush(SIDE_BOX[1], (2.7, 42.2), (11.20, 11.90), "bright slot"),
    *(Flush(line, (4.7, 42.2), (13.40, 14.10), "slot") for line in MIDDLE_BOX),
    *(Flush(line, (4.5, 8.4), (11.2, 14.9), "louvre") for line in (((-17.55, 118.0), (-17.5, 140.3)), ((18.3, 118.0), (18.15, 140.4)))),
    Flush(((-17.5, 140.3), (18.15, 140.4)), (16.3, 22.6), (11.3, 14.9), "louvre"),
    *(Flush(line, (2.4, 6.7), (10.7, 14.9), "louvre") for line in (((-9.3, 165.6), (-9.3, 182.7)), ((10.1, 165.6), (10.0, 182.7)))),
    Flush(((52.35, 42.2), (46.2, 57.5)), (0, WOOD_WIDE), (TERRACE_FALL[2], TERRACE_GLASS[1]), "wood"),
    Flush(((-51.6, 42.2), (-45.4, 57.5)), (0, WOOD_WIDE), (TERRACE_FALL[2], TERRACE_GLASS[1]), "wood"),
    *(Flush((STRIP[2], STRIP[1]), reach, (LOW, STRIP_OPENING_TOP), "opening") for reach in STRIP_OPENINGS),
    Flush(BAY_LINE, (0, math.dist(*BAY_LINE)), (BAY_ROW[0] - BAY_FRAME, BAY_ROW[1] + BAY_FRAME), "frame"),
    *(Flush(line, (math.dist(*line) / 2 - DOOR[0] / 2, math.dist(*line) / 2 + DOOR[0] / 2), DOOR[1], "door") for line in blunt_ends()),
    *kerb_flush(),
)  # fmt: skip


# ---------------------------------------------------------------- the picture of the dark glass
class Strip(NamedTuple):
    """One strip across the glass picture: its first and last row, the metres it is high, a pane's width, the width of its bars, the level bars'
    heights over the sill, and their paint. The brief's #9EA3A6 did not show: in shade the app's tone curve takes a thin bar that is mixed with its
    glass down to the glass's own light. In the film each bar adds the light of 0.03 to 0.04 m of wall; #D3D4D0, 0.07 m wide, added half of that."""

    rows: tuple
    high: float
    pane: float = BAR_EVERY
    bar: float = 0.09
    levels: tuple = ()
    paint: str = "#E4E5E3"


GLASS_SHEET, GLASS_PANES, GUTTER = 1024, 5, 4  # five kinds of pane side by side; between two strips each one's edge runs on for so many rows
DARK_BAR = "#14191C"  # M: on the kerb the bars are darker than the panes (photo of 2 June 2025)
GLASS_STRIPS = {
    "head": Strip((4, 144), 3.60, levels=(2.60,)), "pier": Strip((152, 216), 1.60), "block": Strip((224, 344), 3.10, levels=(1.0, 1.9)),
    "walkway": Strip((352, 472), 2.15, STRIP_BAR, POST_WIDE, (), "#A2A5A7"),  # posts, as light as the wall
    "kerb": Strip((480, 676), 4.95, KERB_BAY, 0.05, tuple(h - KERB_ROWS[0] for h in KERB_ROWS[1:-1]), DARK_BAR),
    "shop": Strip((684, 792), 3.70, SHOP_BAY, 0.05, (), DARK_BAR),
    # its bars narrower and darker than the letters, or the level one at 12.80 would strike them through
    "name": Strip((800, 988), FRONT_HEAD - FRONT_FOOT, (FRONT_GLASS_U[0] - FRONT_GLASS_U[1]) / FRONT_PANES, 0.07, (), "#D3D4D0"),
    "slot": Strip((996, 1018), 0.70),
}  # fmt: skip

# The letters behind the front glass, laid into its picture (owner's ruling; M: the same two film frames, whose glass is told above)
SIGN, SIGN_WIDE, SIGN_ROW, SIGN_MIDDLE = "SAN FRANCISCO", 18.0, (12.15, 13.60), 0.2  # the middle 0.5 on glass 2 m behind the edge
SIGN_BLANK, SIGN_STROKE, SIGN_PAINT = 0.30, 0.115, "#E4E5E3"  # a blank's and a stroke's width in parts of the height; the paint is judged in the app

# The pages of the glass's light: a whole number added to a pane's place up the picture. The owner's ruling has every fourth run of bays warm.
USUAL, WARMER, OTHER, UNLIT = range(4)
RUN_ROWS, RUN_BAYS, RUN_WARM = (HEAD_ROW, PIER_ROW, BLOCK_ROW), (3, 5), 4  # rows lit in runs of so many whole bays, every fourth one warm
ROW_PAGES = {DARK_ROW: UNLIT, TERRACE_ROW: UNLIT, RETURN_ROW: UNLIT, TERRACE_GLASS: OTHER, STRIP_ROWS[1]: OTHER}

# ---------------------------------------------------------------- light at night (brief, "Night"; colours: look guide, section 7), linear
WARM, NEUTRAL, FLOODLIGHT = np.array([1.0, 0.70, 0.40]), np.array([1.0, 0.84, 0.64]), np.array([1.0, 0.95, 0.86])  # the last: the apron's masts
# Weak light has to be nearly neutral: the app's tone curve takes nearly all of a lowest channel under 0.08 off all three, and 0.12 of the warm light
# came out orange (D, trial)
PALE = np.array([1.0, 0.94, 0.87])
FOLD_LIGHT, LETTER_LIGHT = 0.12 * PALE, 0.20 * NEUTRAL  # S
PAGES = (  # each strip's light at the middle of a pane: USUAL, WARMER, OTHER, UNLIT
    {
        "head": 0.40 * NEUTRAL, "pier": 0.45 * NEUTRAL, "block": 0.45 * NEUTRAL, "walkway": 0.35 * NEUTRAL, "kerb": 0.30 * NEUTRAL,
        "shop": 0.45 * NEUTRAL, "name": FOLD_LIGHT, "slot": 0.16 * NEUTRAL,
    },
    dict.fromkeys(("head", "pier", "block"), 0.35 * WARM),
    {"head": FOLD_LIGHT, "pier": 0.16 * PALE, "walkway": 0.08 * PALE, "slot": 0.30 * NEUTRAL},
    {},
)  # fmt: skip
PANE_FOOT_LIGHT, PANES_VARY = 0.65, (1.02, 0.94, 0.98, 0.92, 1.00)  # of the light at a pane's head; the five kinds of pane, a tenth apart
FLOODED, SOFT, WALKWAY_LIT, METAL_LIGHT = 0.045, 0.015, 0.030, 0.02  # of FLOODLIGHT: walls toward the airfield, long walls, walkways (night film); S
CANOPY_LIGHT = 0.60 * NEUTRAL, 0.04 * PALE  # its underside, and from above (S)
LIT_BEYOND = 0.17  # which way a wall must look at least to be lit: within 80 degrees of +v
DRUM_FADE = -0.15, 0.35  # between these a drum's light grows from the long walls' to the airfield's: how far the wall there looks toward +v (S)

# ---------------------------------------------------------------- the open storeys (brief, "Under the storeys")
FLOOR_OUT, FLOOR_H = 0.40, (0.12, 0.30)  # the floor's edge behind the face; its height over the ground there and at the back (floor_level)
FLOOR_PIECE = 10.0  # metres: a floor follows the ground in pieces no longer than this (S)


class Foot(NamedTuple):
    """An open storey along the building's outline, anticlockwise from one corner to another: up to where, how deep, and its back wall's material."""

    name: str
    ends: tuple
    height: float
    deep: float
    back: str


FEET = (
    Foot("Boarding Area D", ((35.3, 63.1), (-34.8, 63.2)), 3.65, 4.70, "dark_gap"),
    Foot("north corner", ((-63.5, 61.86), (-65.9, 37.6)), 3.65, 1.00, "slate"),
)
COLUMN, COLUMN_BEHIND, COLUMN_EVERY = 0.90, 0.90, 13.70  # M: 13.5 m on the south tip's front in the film at 3:20
# Under the head's front the film (3:28 less 52 s, and 2:36) shows a leg every 5.19 m, one and a half panels of the wall over it, and every second one
# is a brace: two struts that lean from one head outward to the ground. The brief has 13.7 m and struts that open upward. Metres from the first
# corner of each line: columns, then braces. The middle front is hidden in every film, so its legs stand even (S).
FRONT_LEGS = (
    (((61.0, 263.6), (49.1, 263.7), (27.4, 259.7)), (1.6, 12.0, 22.4), (6.8, 17.2, 27.6)),
    (((21.1, 258.1), (-18.75, 258.3)), (4.36, 14.74, 25.12, 35.5), (9.55, 19.93, 30.31)),
    (((-36.6, 261.5), (-48.85, 263.7), (-60.3, 263.6)), (1.4, 11.8, 22.2), (6.6, 17.0)),
    (TIP_LINES[0], (13.0, 26.7), ()), (TIP_LINES[1], (11.6, 25.3), ()),
)  # fmt: skip
BRACE_DEEP, BRACE_FOOT = (0.90, 1.35), -1.00  # from and to behind the face (S); its foot under the ground
BRACE_HEAD, BRACE_LEG = (1.35, 3.20, 0.85, 3.05), (4.45, 3.75, 0.30)  # M: half its width and height outside, inside; the foot's far and near side
BEHIND_BRACE = 1.50  # so far behind the face stands the column under a brace's head (M: it is seen in the shade under it)
STUB_COLUMN = 1.60  # the column under a stub stands so far behind its blunt end (M)
WALK_COLUMN, WALK_COLUMN_BEHIND = 0.80, 1.00
WALK_COLUMNS = (  # an outline's outer walls, the first column's place along them, and one more every so many metres up to the last
    (((115.71, -4.82), (92.71, 18.34), (92.2, 24.0), (95.5, 27.7), (88.0, 35.6), (80.4, 65.0), (35.2, 78.55)), 5.0, 13.7, 116.0),
    ((LOW_END[3], LOW_END[2]), 5.0, 13.7, 8.0), (tuple(p[:2] for p in LINK[3:5]), LINK_POST, 13.7, 15.0),
    (tuple(p[:2] for p in CORRIDOR[2:5]), 5.0, 9.5, 62.0),
)  # fmt: skip

# ---------------------------------------------------------------- paints (brief, "Materials")
MATERIALS = {  # colour, by which a picture is multiplied; roughness, reflection, tint of the reflection
    "roof_white": ("#DCDBD6", 0.90, 1.0, 1.0), "roof_grey": ("#9C978D", 0.90, 1.0, 1.0), "panel_grey": ("#D3D4D0", 0.55, 1.0, 1.0),
    "metal_dark": ("#7F8285", 0.50, 1.0, 1.0), "roof_metal": ("#C3C6C8", 0.85, 1.0, 1.0), "drum_metal": ("#C3C5C6", 0.45, 1.0, 1.0),
    "dark_glass": ("#FFFFFF", 0.15, 0.3, 7.667), "wood": ("#8A6B54", 0.70, 1.0, 1.0), "dark_gap": ("#3A3C3E", 0.90, 0.3, 1.0),
    "canopy_glass": ("#A6B2AD", 0.85, 1.0, 1.0),  # as matt as Terminal 1's: at 0.35 a level pane shone white toward the sun
    "slate": ("#B9C2CC", 0.55, 1.0, 1.0),  # the kerb's own paint: its panels as they are, slate and the north corner's foot darker by tone
}  # fmt: skip
SLATE, KERB_PANEL_PAINT, FOOT_PAINT = "#5E646C", "#B9C2CC", "#2E3A4C"
PAVEMENT, STEEL = "#7E7F80", "#828789"  # as at Terminal 1
DOOR_PAINT = "#9EA3A6"  # the stubs' doors (S)
SHEET_PAINT = "#B4BABD"  # the folded roof's sheets; its upright edge has the material's own paint, as light as the wall under it (M, stills 3 and 4)
SLOT_PAINT = "#6A6D70"  # M, still 5: the long box's slots have 0.18 of their wall's light
RIM_HIGH = 0.25  # a rim's outer face, paler than the wall under it (brief)

# ---------------------------------------------------------------- pictures: metres and pixels
# Panels: as wide as four bars of the glass. Joints' width, and the tones of upright and level ones: in the film the upright ones are far deeper (M)
TILE, TILE_BARS, TILE_HIGH, TILE_JOINT = 512, 4, 4.60, (0.03, (0.80, 0.92))
KERB_TILE, KERB_TILE_ROWS, KERB_ROW, KERB_JOINT = 256, 4, 0.65, (0.04, (0.88, 0.88))  # M, photo of 2 June 2025: a joint every 0.65 m, not 1.15
SHEET_WIDE, SHEET_HIGH, SHEET_TIMES = 256, 256, 8  # ribs, seams, blades and plain paint side by side, each so many times up the sheet
SHEET_COLUMNS = {"ribs": 0.125, "seams": 0.375, "blades": 0.625, "plain": 0.875}
RIB_EVERY, SEAM_EVERY, BLADE_EVERY = 0.30, 0.90, 0.20  # M; blades S
SHEET_TONES = {"ribs": (0.30, 0.90), "seams": (0.09, 0.80), "blades": (0.40, 0.62)}  # the darker part of each, and its tone
SHINE_LEFT, SLOT_SHINE = 0.10, 0.04  # how much of the glass's reflection a bar keeps, and a dark slot

# The picture of the light, 30 pixels a metre along the glass and 10 up it: the glass's four pages one over the other, each laid out as the glass's
# own picture, and in what they leave free, first and last row, the light of all else. Dark rows part them, since far off neighbours mix.
LIGHT_SHEET = 256, 1024
LIGHT_ROWS = {"drums": (380, 396), "edges": (410, 426), "canopy below": (440, 456), "canopy above": (470, 486), "walls": (868, 996)}
WALL_PAGE, WALL_PAGES, WALL_STEP = 8, 32, 0.0015  # a pale wall's page is so many heights of the tile, more than any wall has; a step lighter each
WALL_MIDDLE = 3.75  # added to a wall's place up the tile, it brings all walls into the even middle of their page
DRUM_REACH, EDGE_ASIDE = 0.06, 0.05  # how far a drum's wall and the folded roof's parts move inside their columns of the sheet, to tell their light
CANOPY_PANES, CANOPY_JOINT = 2, 0.08  # bays of the canopy side by side in the picture, and the dark joint between two, metres (S)


def light_row(name):
    """The middle of one of the light's bands, up its picture."""
    return sum(LIGHT_ROWS[name]) / 2 / LIGHT_SHEET[1]


# How a material's places lead to its light: scale and shift across, then up. A scale of 0 gives every place one spot.
WALL_RISE = (LIGHT_ROWS["walls"][1] - LIGHT_ROWS["walls"][0]) / LIGHT_SHEET[1] / (WALL_PAGES * WALL_PAGE)
LIGHT_PLACES = {
    "dark_glass": ((1.0, 0.0), (1 / len(PAGES), 0.0)),
    "panel_grey": ((0.0, 0.5), (WALL_RISE, LIGHT_ROWS["walls"][0] / LIGHT_SHEET[1] + WALL_MIDDLE * WALL_RISE)),
    "drum_metal": ((0.2 / DRUM_REACH, 0.25 - SHEET_COLUMNS["ribs"] * 0.2 / DRUM_REACH), (0.0, light_row("drums"))),  # its middle at 0.25
    "roof_metal": ((0.25 / EDGE_ASIDE, 0.5 - SHEET_COLUMNS["seams"] * 0.25 / EDGE_ASIDE), (0.0, light_row("edges"))),  # edges at 0.75, sheets at 0.25
}  # fmt: skip

PICTURED = "dark_glass", "panel_grey", "slate", "roof_metal", "drum_metal", "dark_gap", "canopy_glass"  # these keep their places in the file


def tint(material, colour):
    """What a vertex has to carry for a part to come out in a colour on a material."""
    return textures.to_linear(textures.rgb(colour)) / textures.to_linear(textures.rgb(MATERIALS[material][0]))


UP, DOWN = (0, 0, 1), (0, 0, -1)
PLACES, NEAR = 4, 1.2e-4  # corners are kept to 0.1 mm; a corner this near to an edge lies on it
MERGED = 1e-3  # places in the plan this near to each other, or to a line, become one: no triangle is thinner
SAME = 0.004  # heights this near to each other at one corner are one height
LOW_STEP = 0.36  # a step between two roofs no higher than this has the upper roof's covering, not a wall's


class Look(NamedTuple):
    """What a face looks like: its material, how light it is beside the material's colour, and two functions of a corner: on a round shape its
    normal, and its place on the material's picture."""

    material: str
    tone: float = 1.0
    bent: object = None
    drawn: object = None
    runs: object = None  # of a pane: how far along its wall a corner lies, and the places where another light begins with that light's look
    light: object = None  # of a pale wall or metal edge: its light at night in parts of FLOODLIGHT, where the wall's place does not tell it


WHITE, GREY_ROOF, METAL, EDGE_METAL, DARK, DOME_GLASS = (
    Look(name) for name in ("roof_white", "roof_grey", "metal_dark", "roof_metal", "dark_gap", "canopy_glass")
)
SHEET_METAL, EDGE_METAL = EDGE_METAL._replace(tone=tint("roof_metal", SHEET_PAINT), light=0.0), EDGE_METAL._replace(light=FLOODED)
PANEL, CORNER, PLANT_SIDE, STEEL_LOOK, DOOR_LOOK = (
    Look("panel_grey", tint("panel_grey", colour)) for colour in ("#C3C6C8", "#B0B3B5", "#A9ADAF", STEEL, DOOR_PAINT)
)
PLANT_SIDE, STEEL_LOOK = PLANT_SIDE._replace(light=0.0), STEEL_LOOK._replace(light=0.0)
WALK = Look("panel_grey", tint("panel_grey", "#A2A5A7"), light=WALKWAY_LIT)
CANOPY_ABOVE, CANOPY_BELOW = (
    DOME_GLASS._replace(drawn=lambda p, row=light_row(name): ((p[0] + RECESS_U) / KERB_BAY / CANOPY_PANES, row))
    for name in ("canopy above", "canopy below")
)
KERB_PANEL, SLATE_LOOK, FOOT_LOOK = (Look("slate", tint("slate", colour)) for colour in (KERB_PANEL_PAINT, SLATE, FOOT_PAINT))
TALL_SLATE = SLATE_LOOK._replace(drawn=lambda p: (p[0] / KERB_BAY, (p[2] - KERB_ROWS[-1]) / (2 * KERB_ROW * KERB_TILE_ROWS)))  # one joint, not two
PAVED = Look("roof_white", tint("roof_white", PAVEMENT))
SILL = Look("roof_grey", 0.60)  # matt and dark: in its wall's own paint a sill mirrored the sky and was a white line under every pane (D)


def on_sheet(column, every, look, along_=lambda p: p[2]):
    """A look with one of the sheet's patterns, which repeats every so many metres up the wall, or along whatever along_ measures."""
    return look._replace(drawn=lambda p: (SHEET_COLUMNS[column], along_(p) / (every * SHEET_TIMES)))


def slot_look(page):
    """A long slot of the pier's box: dark by day, lit at night. Both rows of slots are 0.7 m high."""
    foot = lambda h: next(row.row[0] for row in FLUSH if "slot" in row.look and row.row[0] - 0.01 <= h <= row.row[1] + 0.01)
    up = lambda h: page + glass_v("slot", (h - foot(h)) / GLASS_STRIPS["slot"].high)
    return Look("dark_glass", drawn=lambda p: (p[1] / BAR_EVERY / GLASS_PANES, up(p[2])))


FLUSH_LOOKS = {
    "slot": slot_look(USUAL), "bright slot": slot_look(OTHER), "opening": DARK,
    "louvre": on_sheet("blades", BLADE_EVERY, Look("drum_metal", LOUVRE_TONE)),
    "wood": Look("wood"), "frame": WHITE, "door": DOOR_LOOK, "slate": SLATE_LOOK, "tall slate": TALL_SLATE, "kerb panel": KERB_PANEL,
}  # fmt: skip
BACK_LOOKS = {"dark_gap": DARK, "slate": FOOT_LOOK}


# ================================================================ where a face lies on its picture
def bar_lines():
    """The walls whose panels keep step with the bars of their glass: a point where a bar stands, the wall's direction, and metres from bar to bar."""
    for band in BANDS:
        if band.strip in ("head", "pier", "kerb") and (panes := glazing(band, BANDS)):
            start, end = max(panes, key=lambda pane: pane[1] - pane[0])
            yield np.array(band.line[0]) + start * band.way, band.way, (end - start) / max(1, round((end - start) / band.bar)), band.length


def bars_along(corners, out, usual):
    """How many bars a place lies along its wall: counted from one of its glass's bars, or by the usual pitch where the wall has no glass."""
    along_ = np.array([-out[1], out[0]])
    for start, way, bay, long in BAR_LINES:
        off = np.asarray(corners)[:, :2] - start
        if along_ @ way > 0.999 and np.abs(off[:, 0] * way[1] - off[:, 1] * way[0]).max() < 0.02 and np.abs(off @ way).max() < long:
            return lambda p: (p[:2] - start) @ way / bay
    return lambda p: p[:2] @ along_ / usual


def wall_light(look, corners, out):
    """How strongly the apron's masts light a pale wall at night: the walls toward the airfield and the boxes' ends most, the pier's long sides a
    third of it. So it changes at corners only. A paint darker than the walls' own, and the darkening at the ground, take their part of it."""
    if abs(out[2]) > 0.3:
        return 0.0
    shade = float(np.mean([ground_shade(p[2] - ground(p[0], p[1])) for p in corners]))
    if look.light is not None:
        return shade * look.light
    u, v, h = np.mean(corners, axis=0)
    if v < 57 or h < FEET[0].height or abs(u) > 89:
        return 0.0
    boxes = 117.9 < v < 182.8 and abs(u) < 18.5 and h > PIER_RIM
    return shade * min(1.0, float(np.mean(look.tone / PANEL.tone))) * (FLOODED if out[1] > LIT_BEYOND or boxes else SOFT)


def on_panels(look, corners, out):
    page = WALL_PAGE * round(wall_light(look, corners, out) / WALL_STEP)
    if abs(out[2]) > 0.3:
        return lambda _: (0.5, page + 0.5)
    bars = bars_along(corners, out, BAR_EVERY)
    return lambda p: (bars(p) / TILE_BARS + 0.25, page + (p[2] - HEAD_ROW[0]) / TILE_HIGH)


def on_kerb_panels(_, corners, out):
    bars = bars_along(corners, out, KERB_BAY)
    return lambda p: (bars(p), (p[2] - KERB_ROWS[-1]) / (KERB_ROW * KERB_TILE_ROWS))


def on_seams(look, _, out):
    """The folded roof's seams run down its slopes and its upright edges. The edges, which are lit at night, stand to the right in their column."""
    along_ = np.array([-out[1], out[0]]) if abs(out[2]) < 0.3 else np.array([1.0, 0.0])
    column = SHEET_COLUMNS["seams"] + (EDGE_ASIDE if look.light else -EDGE_ASIDE)
    return lambda p: (column, p[:2] @ along_ / (SEAM_EVERY * SHEET_TIMES))


def on_ribs(_, corners, __):
    """A drum's ribs. The farther its wall looks toward the airfield, the farther to the right it stands in its column: that tells its light."""
    middle = min(DRUMS, key=lambda centre: math.dist(centre, np.mean(corners, axis=0)[:2]))
    across = lambda p: SHEET_COLUMNS["ribs"] + DRUM_REACH * (p[1] - middle[1]) / DRUM_RINGS[0][0]
    return lambda p: (across(p), p[2] / (RIB_EVERY * SHEET_TIMES))


PLACED = {
    "panel_grey": on_panels, "slate": on_kerb_panels, "roof_metal": on_seams, "dark_gap": lambda *_: lambda _: (SHEET_COLUMNS["plain"], 0.5),
    "drum_metal": on_ribs, "canopy_glass": lambda *_: lambda _: (0.5, 0.8),  # a dark spot of the light's picture
}  # fmt: skip


def placed(look, corners, out):
    """A face's look with its place on its material's picture. Without one it would show a single spot of it, so that stops the build."""
    if look.drawn or look.runs or look.material not in PICTURED:
        return look
    if look.material not in PLACED:
        raise ValueError(f"a face of {look.material} without a place on its picture at {np.round(corners[0], 2).tolist()}")
    return look._replace(drawn=PLACED[look.material](look, corners, normalised(np.asarray(out, float))))


# ================================================================ closed shapes of flat faces
class Shell:
    """One closed shape made of flat faces. Faces need not share all their corners: every edge is given those that lie on it."""

    def __init__(self, name):
        self.name, self.faces = name, []

    def add(self, corners, what, out):
        """out is a rough outward direction."""
        rings, out = [np.round(np.asarray(corners, float), PLACES)], np.asarray(out, float)
        if abs(out[2]) < 0.3 and what.material != "dark_gap":  # rows for the darkening at the ground
            for over in (0.0, 0.15, 0.30, 1.40):
                rings = [part for ring in rings for part in self._cut(ring, [p[2] - ground(p[0], p[1]) - over for p in ring])]
        self.faces += [(ring, placed(what, ring, out), out) for ring in rings]

    def plain(self, corners, what, out):
        """A face without rows for the darkening at the ground: on a slanting edge their rounded corners would not find each other."""
        corners = np.round(np.asarray(corners, float), PLACES)
        self.faces.append((corners, placed(what, corners, out), np.asarray(out, float)))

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
        """The shape in the model's own numbers."""
        made = Solid(self.name)
        nodes = np.unique(np.concatenate([ring for ring, *_ in self.faces]), axis=0)
        for ring, what, out in self.faces:
            kept = self._filled(self._noded(ring, nodes), out)
            if not kept:
                raise ValueError(f"{self.name}: a face without width: {np.round(ring, 4).tolist()}")
            # All triangles come wound one way. The largest one tells which way that is, and the face's normal: a sliver's own is noise.
            flat = max((np.cross(b - a, c - a) for a, b, c in kept), key=np.linalg.norm)
            turned, flat = flat @ out < 0, normalised(flat * np.sign(flat @ out))
            upright = abs(out[2]) < 0.3
            if np.max(what.tone) > 1:
                raise ValueError(f"{self.name}: a tone of {what.tone} on {what.material}: the file cuts a vertex colour at 1")
            for corner in kept:
                corner = corner[::-1] if turned else corner
                tones = [what.tone * (ground_shade(p[2] - ground(p[0], p[1])) if upright else 1.0) for p in corner]
                normals = [normalised(what.bent(p)) for p in corner] if what.bent else [flat] * 3
                spots = [what.drawn(p) for p in corner] if what.drawn else None
                made.face([p - ORIGIN for p in corner], what.material, spots, normals, tones)
        return made


class Cell(NamedTuple):
    """A part of a wall that looks different: from and to along the wall, foot and head. A sunk one stands behind the wall by the first of sunk,
    its sides closed; where the glass goes on round a corner, the second or third is the way to the corner that both panes share, else None."""

    start: float
    end: float
    foot: float
    head: float
    look: Look
    sunk: tuple = ()


def axis_of(a, b):
    """The direction, u or v, in which the places along a wall are counted. At 45 degrees it is v."""
    return 0 if abs(b[0] - a[0]) > abs(b[1] - a[1]) + 1e-6 else 1


def wall(shell, ends, heights, looks):
    """An upright wall between two points seen from above. heights are its feet and its heads at both ends; looks is its outward
    direction, the cells in it, of which the last one wins, and its own look. Cells count along u or v, whichever way the wall runs."""
    (low, high), (out, cells, base) = heights, looks
    a, b = (np.asarray(p, float) for p in ends)
    axis = axis_of(a, b)
    if a[axis] > b[axis]:
        a, b, low, high = b, a, low[::-1], high[::-1]
    span = (a[axis], b[axis])
    line = lambda pair: lambda x: float(np.interp(x, span, pair))
    under, over = line(low), line(high)
    cells = [c for c in cells if c.start < span[1] - 1e-6 and c.end > span[0] + 1e-6 and c.foot < max(high) and c.head > min(low)]
    cuts = sorted({*span, *(round(x, 5) for c in cells for x in (c.start, c.end) if span[0] + 1e-4 < x < span[1] - 1e-4)})
    rows = sorted({round(h, 5) for c in cells for h in (c.foot, c.head) if max(low) + 1e-4 < h < min(high) - 1e-4})
    levels = [under, *((lambda x, h=h: h) for h in rows), over]

    def which(x, h):
        return max((k for k, c in enumerate(cells) if c.start < x < c.end and c.foot < h < c.head), default=-1)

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
        k = which(middle, sum(height(middle) for height in between) / 2)
        if runs and runs[-1][2] == k:
            runs[-1][1] = x1
        else:
            runs.append([x0, x1, k])
    return map(tuple, runs)


def _pane(shell, line, run, heights, looks):
    (a, b, axis), (x0, x1, k), (foot_of, head_of), (out, cells, base) = line, run, heights, looks
    at = lambda x: a + (b - a) * (x - a[axis]) / (b[axis] - a[axis])
    corners = [(*at(x0), foot_of(x0)), (*at(x1), foot_of(x1)), (*at(x1), head_of(x1)), (*at(x0), head_of(x0))]
    kept = [c for i, c in enumerate(corners) if math.dist(c, corners[i - 1]) > 1e-4]
    if len(kept) < 3:
        return
    if k >= 0 and cells[k].sunk:
        inside_ = lambda c: c.start < x0 + 1e-3 and c.end > x1 - 1e-3 and c.foot < cells[k].foot < cells[k].head < c.head
        frames = [c.look for c in cells[:k] if not c.sunk and inside_(c)]
        _recess(shell, corners, (x0, x1, cells[k]), frames[-1] if frames else base)
    else:
        shell.add(kept, cells[k].look if k >= 0 else base, (*out[:2], 0.0))


def in_runs(ring, look):
    """The parts of a pane that have one light each."""
    if not look.runs:
        return [(ring, look)]
    along_, starts = look.runs
    found = []
    for (_, own), (start, _) in pairwise(starts):
        off = [along_(p) - start for p in ring]
        if max(off) < 1e-3:  # it ends before this light begins
            return [*found, (ring, own)]
        if min(off) < -1e-3:
            before, ring = Shell._cut(ring, off)
            found.append((before, own))
    return [*found, (ring, starts[-1][1])]


def _recess(shell, corners, part, base):
    """Part of a sunk cell, from x0 to x1 along its wall: the pane, and the sides that close it where the cell ends. Its sill falls outward."""
    x0, x1, cell = part
    if max(abs(corners[i][2] - h) for i, h in enumerate((cell.foot, cell.foot, cell.head, cell.head))) > 1e-3:
        raise ValueError(f"{shell.name}: glass at {np.round(corners[0], 2).tolist()} does not fit into its wall")
    plain, *turned = cell.sunk
    begins, ends = abs(x0 - cell.start) < 1e-3, abs(x1 - cell.end) < 1e-3

    def shift(x):
        """The way inward at a place along the wall: near a corner the glass goes round, it turns by and by to the one both panes share."""
        lean = [max(0.0, 1 - abs(x - at) / TURN_REACH) * (way - plain) for at, way in zip((cell.start, cell.end), turned) if way is not None]
        return plain + sum(lean)

    left, right = shift(x0), shift(x1)
    front = [np.array(c) for c in corners]
    back = [c + [*way, SILL_FALL if i < 2 else HEAD_RISE] for i, (c, way) in enumerate(zip(front, (left, right, right, left)))]
    for piece, look in in_runs(back, cell.look):
        shell.add(piece, look, (*np.negative(normalised(plain)), 0.0))
    middle = sum(front) / 4
    for i, shut in enumerate((True, ends and turned[1] is None, True, begins and turned[0] is None)):
        if shut:
            j = (i + 1) % 4
            shell.add([front[i], front[j], back[j], back[i]], base if i else SILL, middle - (front[i] + front[j]) / 2)


def rectangle(u, v):
    return [(u[0], v[0]), (u[1], v[0]), (u[1], v[1]), (u[0], v[1])]


def closed(points):
    """The edges round an outline."""
    return list(pairwise([*points, points[0]]))


def outward(a, b):
    """The way out of the edge from a to b of an anticlockwise outline."""
    return np.array([b[1] - a[1], a[0] - b[0], 0.0]) / math.dist(a, b)


# ================================================================ the plan: all roofs side by side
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


class Side(NamedTuple):
    """One side of a roof with a rim: its kind of edge, the rim's top, and the deck behind it."""

    kind: str
    rim: float
    deck: float

    def section(self):
        """The edge's section inward: distance from the outer face and height."""
        if self.kind == "K":
            return KERB_EDGE
        if self.kind == "T":
            begins, fall, low = TERRACE_FALL
            return (0.0, self.rim), (UPRIGHT, self.rim - RIM_FALLS["T"]), (begins, self.deck), (begins + (self.deck - low) / fall, low)
        lip = (0.0, self.rim), (BROAD_WIDE if self.kind == "B" else RIM_WIDE, self.rim - RIM_FALLS[self.kind])
        if self.kind in "AB":
            return *lip, (UPRIGHT_AT, self.deck)
        start = min(self.deck + FALL_OVER, self.rim - FALL_UNDER)
        fall = FALL_ASLANT if self.kind == "E" else FALL
        return *lip, (FALL_AT, start), (FALL_AT + (start - self.deck) / fall, self.deck)


class Facet(NamedTuple):
    """A flat part of a roof: its outline seen from above, convex and anticlockwise, and its height as the three numbers of a plane."""

    outline: np.ndarray
    plane: np.ndarray

    def height(self, points):
        return np.column_stack([np.ones(len(points)), points]) @ self.plane

    def holds(self, points):
        """Which of many places lie in it or on its edge."""
        a, b = self.outline, np.roll(self.outline, -1, axis=0)
        off = np.asarray(points)[:, None] - a
        return ((b - a)[:, 0] * off[:, :, 1] - (b - a)[:, 1] * off[:, :, 0] >= -1e-6 * np.linalg.norm(b - a, axis=1)).all(1)


def facet(corners):
    """The facet with these corners, each u, v and h, which lie in one plane."""
    corners = np.asarray(corners, float)
    a, b, c = corners[:3, :2]
    if np.cross([*(b - a), 0], [*(c - a), 0])[2] < 0:
        corners = corners[::-1]
    plane = np.linalg.lstsq(np.column_stack([np.ones(len(corners)), corners[:, :2]]), corners[:, 2], rcond=None)[0]
    made = Facet(corners[:, :2], plane)
    if np.abs(made.height(corners[:, :2]) - corners[:, 2]).max() > 1e-3:
        raise ValueError(f"a facet that is not flat: {corners.tolist()}")
    return made


def folds(levels, u, beyond=6.0):
    """Facets side by side along v, folded at each v and height of levels, from one u to another. The first and the last run on beyond."""
    levels = list(levels)
    (v0, h0), (v1, h1), (v2, h2), (v3, h3) = levels[0], levels[1], levels[-2], levels[-1]
    levels[0] = v0 - beyond, h0 - beyond * (h1 - h0) / (v1 - v0)
    levels[-1] = v3 + beyond, h3 + beyond * (h3 - h2) / (v3 - v2)
    return [facet([(u[0], a, h), (u[1], a, h), (u[1], b, k), (u[0], b, k)]) for (a, h), (b, k) in pairwise(levels)]


def anticlockwise(corners):
    """Corners with the side that begins at each, u, v and Side or None, turned to run anticlockwise."""
    ring = np.array([c[:2] for c in corners], float)
    after = np.roll(ring, -1, axis=0)
    if (ring[:, 0] * after[:, 1] - after[:, 0] * ring[:, 1]).sum() > 0:
        return corners
    n = len(corners)
    return [(*corners[n - 1 - k][:2], corners[(n - 2 - k) % n][2]) for k in range(n)]


def strips(corners):
    """The facets behind the rims of an anticlockwise outline. A strip ends halfway to a side of its own kind and at any other's wall line;
    round a corner that points inward it ends halfway. Where strips lie over one another the highest counts, so a short side needs no care."""
    points, sides = [np.array(c[:2], float) for c in corners], [c[2] for c in corners]
    ways = [normalised(b - a) for a, b in closed(points)]
    into = [np.array([-w[1], w[0]]) for w in ways]

    def run(i, corner, other):
        """How far along side i its strips' end moves for each metre inward, at the corner it shares with another side."""
        first, second = (other, i) if corner == i else (i, other)
        turn = ways[first][0] * ways[second][1] - ways[first][1] * ways[second][0]
        if abs(turn) < 0.008:
            return 0.0
        halfway = sides[other] and (turn < 0 or sides[other] == sides[i])
        return float(np.linalg.solve([into[other], into[i]], [1.0 if halfway else 0.0, 1.0]) @ ways[i])

    found = []
    for i in (i for i in range(len(points)) if sides[i]):
        after, long = (i + 1) % len(points), math.dist(points[i], points[(i + 1) % len(points)])
        start, end = run(i, i, i - 1), run(i, after, after)
        at = lambda s, d, h, i=i: (*(points[i] + s * ways[i] + d * into[i]), h)
        for (d0, h0), (d1, h1) in pairwise(sides[i].section()):
            if long + (end - start) * d1 > 1e-3:
                found.append(facet([at(start * d0, d0, h0), at(long + end * d0, d0, h0), at(long + end * d1, d1, h1), at(start * d1, d1, h1)]))
                continue
            tip = long / (start - end)  # its two ends meet before the strip is over
            if tip > d0 + 1e-3:
                height = h0 + (h1 - h0) * (tip - d0) / (d1 - d0)
                found.append(facet([at(start * d0, d0, h0), at(long + end * d0, d0, h0), at(start * tip, tip, height)]))
            break
    return found


def crossing(one, two):
    """The line along which two facets have one height, inside both, or None."""
    apart = one.plane - two.plane
    if max(one.outline.min(0) - two.outline.max(0)) > 0 or max(two.outline.min(0) - one.outline.max(0)) > 0 or math.hypot(*apart[1:]) < 1e-6:
        return None
    way = normalised(np.array([-apart[2], apart[1]]))
    start = -apart[0] * apart[1:] / (apart[1:] @ apart[1:])
    low, high = -1e4, 1e4
    for outline in (one.outline, two.outline):
        for a, b in closed(outline):
            edge = b - a
            rate, off = edge[0] * way[1] - edge[1] * way[0], edge[0] * (start - a)[1] - edge[1] * (start - a)[0]
            if abs(rate) < 1e-9 and off < 0:
                return None
            if rate > 1e-9:
                low = max(low, -off / rate)
            elif rate < -1e-9:
                high = min(high, -off / rate)
    return (start + low * way, start + high * way) if high - low > 0.01 else None


class Mass:
    """One roof: its corners with their sides, and its decks, facets or level heights.

    looks holds what differs from grey roofs over pale panel: roof(centre), walls, cells(out, ends) and the lines along which the roof's look
    changes, below, its underside, and glass, a function of a wall's two ends that tells up to which height at each of them it is glass, with
    pane, the look of that glass. region is the part of the outline that is meant, where the roof is drawn on beyond it. A mass with under, a
    function of many places that gives its underside, hangs in the air.
    """

    def __init__(self, name, corners, decks, *, region=None, looks=None, under=None):
        corners, looks = anticlockwise([(*c, None) if len(c) == 2 else c for c in corners]), looks or {}
        self.name, self.under = name, under
        self.outline = [c[:2] for c in anticlockwise([(*p[:2], None) for p in region or corners])]
        low, high = np.min(self.outline, axis=0) - 1, np.max(self.outline, axis=0) + 1
        flat = lambda h: facet([(*p, h) for p in rectangle((low[0], high[0]), (low[1], high[1]))])
        behind, decks = strips(corners), [d if isinstance(d, Facet) else flat(d) for d in decks]
        self.facets = [*behind, *decks]
        self.roof, self.walls, self.cells = looks.get("roof", lambda _: GREY_ROOF), looks.get("walls", PANEL), looks.get("cells", lambda *_: ())
        self.glass, self.pane, self.below = looks.get("glass"), looks.get("pane"), looks.get("below", WHITE)
        self.rims = {c[2].rim for c in corners if c[2]} if self.walls.material == "panel_grey" else set()  # these are paler than their walls
        edges = [(f, line) for f in self.facets for line in closed(f.outline)]
        pairs = [*combinations(behind, 2), *((a, b) for a in behind for b in decks)]
        self.creases = self._seen([*edges, *((a, line) for a, b in pairs if (line := crossing(a, b)))]) + looks.get("lines", [])

    def _heights(self, points):
        """Each facet's height at each place, or minus infinity outside it."""
        return np.array([np.where(f.holds(points), f.height(points), -np.inf) for f in self.facets])

    def _seen(self, lines, steps=24):
        """The parts of lines along which no other facet lies over the one each comes with."""
        parts = np.linspace(0, 1, steps + 1)
        kept = []
        for own, (a, b) in lines:
            spots = a + parts[:, None] * (b - a)
            on = np.flatnonzero(self._heights(spots).max(0) - own.height(spots) < 1e-4)
            if len(on):
                first, last = parts[max(on[0] - 1, 0)], parts[min(on[-1] + 1, steps)]
                kept.append((a + first * (b - a), a + last * (b - a)))
        return kept

    def tops(self, centres, corners):
        """The heights of many triangles' corners, each triangle on the facet that is the highest over its middle."""
        heights = self._heights(centres)
        which = heights.argmax(0)
        if np.isinf(heights.max(0)).any():
            raise ValueError(f"{self.name}: no roof at {centres[np.isinf(heights.max(0))][:3].round(2).tolist()}")
        planes = np.array([f.plane for f in self.facets])[which]
        return np.einsum("ijk,ik->ij", np.dstack([np.ones(corners.shape[:2]), corners]), planes)


def cut_at(line, outlines):
    """The pieces of a line between the edges of outlines."""
    p, r = np.asarray(line[0], float), np.subtract(line[1], line[0])
    cuts = [0.0, 1.0]
    for outline in outlines:
        q = np.asarray(outline, float)
        e = np.roll(q, -1, axis=0) - q
        across = r[0] * e[:, 1] - r[1] * e[:, 0]
        off = q - p
        with np.errstate(divide="ignore", invalid="ignore"):
            t, s = (off[:, 0] * e[:, 1] - off[:, 1] * e[:, 0]) / across, (off[:, 0] * r[1] - off[:, 1] * r[0]) / across
        cuts += t[(np.abs(across) > 1e-9) & (t > 0) & (t < 1) & (s > -1e-6) & (s < 1 + 1e-6)].tolist()
    long = np.linalg.norm(r)
    return [(p + a * r, p + b * r) for a, b in pairwise(sorted(cuts)) if (b - a) * long > 1e-6]


class Layer(NamedTuple):
    """What is solid over one triangle, from low to high at its three corners. joined tells that it stands right on the layer under it."""

    low: np.ndarray
    high: np.ndarray
    mass: Mass
    joined: bool = False


class Zone(NamedTuple):
    """A part of the building that is open below, up to its soffit, which rises from the outer walls' foot inward."""

    outline: list
    line: np.ndarray  # the outer walls' foot
    height: float
    deep: float
    back: Look

    def level(self, spot):
        """The soffit's height."""
        a, b = self.line[:-1], self.line[1:]
        part = np.clip(((spot - a) * (b - a)).sum(1) / ((b - a) ** 2).sum(1), 0, 1)
        far = np.linalg.norm(a + part[:, None] * (b - a) - spot, axis=1).min()
        return round(self.height + SOFFIT_RISE * min(1.0, far / self.deep), PLACES)


SOLID, ON_COLUMN, IN_BRACE = -1, -2, -3  # what stands over a place of the underside where no open storey lies


class Plan:
    """Masses as one closed shape. Of two that stand over one place the first in the list counts; what hangs is added to what stands.

    dress gives a wall the cells that the tables put into it, as Mass.cells does. zones are the open storeys, columns and braces the outlines of what
    stands in them: a column is a part of the building that goes down to the ground, a brace's own faces are added to the shell."""

    def __init__(self, name, masses, dress):
        self.shell, self.masses, self.dress = Shell(name), masses, dress
        self.zones, self.open, self.columns, self.braces = [], {}, [], []
        lines = self._lines()
        points = [tuple(p) for line in lines for p in line]
        found, _, faces, *_ = delaunay_2d_cdt(points, [(2 * i, 2 * i + 1) for i in range(len(lines))], [], 0, MERGED)
        self.points, faces = np.round(np.array([tuple(p) for p in found]), PLACES), np.array(faces)
        a, b, c = (self.points[faces[:, i]] for i in range(3))
        area = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
        centres = (a + b + c) / 3
        inside_ = np.any([within(centres, m.outline) for m in masses], axis=0)
        inside_ &= ~self._on_the_hull(faces, area)
        if (area[inside_] <= 0).any():
            raise ValueError(f"{name}: rounding turned a triangle over at {centres[inside_ & (area <= 0)][:5].round(3).tolist()}")
        self.faces, self.centres = faces[inside_], centres[inside_]
        self.layers = self._layers()
        self.sides = {(face[i], face[(i + 1) % 3]): k for k, face in enumerate(self.faces) for i in range(3)}

    @staticmethod
    def _on_the_hull(faces, area):
        """Triangles without width at the very outside, where corners of the outline lie on one line. They are peeled off one after another."""
        known = {(face[i], face[(i + 1) % 3]): k for k, face in enumerate(faces) for i in range(3)}
        flat, peeled = {k for k in range(len(faces)) if abs(area[k]) < 1e-3}, set()
        while found := {k for k in flat - peeled if any(known.get((faces[k][(i + 1) % 3], faces[k][i])) in {None, *peeled} for i in range(3))}:
            peeled |= found
        return np.isin(np.arange(len(faces)), list(peeled))

    def _lines(self):
        """The outlines and creases of all masses, without what lies under a mass that comes before."""
        standing, lines = [], []
        for part in self.masses:
            higher = [] if part.under else [m.outline for m in standing]
            for line in closed(part.outline):
                lines += self._shown(cut_at(line, higher), None, higher)
            for line in part.creases:
                lines += self._shown(cut_at(line, [part.outline, *higher]), part.outline, higher)
            if not part.under:
                standing.append(part)
        return lines

    @staticmethod
    def _shown(pieces, own, higher):
        if not pieces:
            return []
        middles = np.array([(a + b) / 2 for a, b in pieces])
        kept = within(middles, own) if own is not None else np.ones(len(pieces), bool)
        for outline in higher:
            kept &= ~within(middles, outline)
        return [piece for piece, keep in zip(pieces, kept) if keep]

    def _layers(self):
        """What is solid over each triangle, from the ground up, no layer inside another."""
        layers, taken = [[] for _ in self.faces], np.zeros(len(self.faces), bool)
        for part in self.masses:
            mine = within(self.centres, part.outline) & (part.under is not None or ~taken)
            if part.under is None:
                taken |= mine
            mine = np.flatnonzero(mine)
            if not len(mine):
                continue
            corners = self.points[self.faces[mine]]
            tops = part.tops(self.centres[mine], corners)
            lows = part.under(corners.reshape(-1, 2)).reshape(-1, 3) if part.under else np.full(tops.shape, LOW)
            for k, low, high in zip(mine, lows, tops):
                layers[k].append(Layer(np.array(low), np.array(high), part))
        self._level(layers)
        return [self._stacked(over) for over in layers]

    def _level(self, layers):
        """Makes heights that meet in one corner of the plan, and differ by rounding only, one height."""
        at = defaultdict(list)
        for k, over in enumerate(layers):
            for layer in over:
                for i in range(3):
                    at[self.faces[k, i]] += [(layer.low, i), (layer.high, i)]
        for spots in at.values():
            found = np.array([heights[i] for heights, i in spots])
            order = np.argsort(found)
            steps = np.concatenate([[0], np.cumsum(np.diff(found[order]) > SAME)])
            for step in range(steps[-1] + 1):
                group = order[steps == step]
                level = round(float(found[group].mean()), PLACES)
                for n in group:
                    spots[n][0][spots[n][1]] = level

    @staticmethod
    def _stacked(over):
        """Layers in order of height. One that begins inside another begins at its top instead, and one that lies wholly inside goes."""
        made = []
        for layer in sorted(over, key=lambda one: (round(one.low.mean(), 1), -one.high.mean())):
            if made and layer.low.mean() <= made[-1].high.mean():
                if layer.high.mean() <= made[-1].high.mean():
                    continue
                layer = Layer(made[-1].high, np.maximum(layer.high, made[-1].high), layer.mass, True)
            made.append(layer)
        return made

    def solid(self):
        for k, face in enumerate(self.faces):
            over = self.layers[k]
            for layer, above in zip(over, [*over[1:], None]):
                spots = self.points[face]
                if above is None or not above.joined:
                    self.shell.add(np.column_stack([spots, layer.high]), layer.mass.roof(self.centres[k]), UP)
                if layer.mass.under and not layer.joined:
                    self.shell.add(np.column_stack([spots, layer.low]), layer.mass.below, DOWN)
            for i in range(3):
                self._walls(k, (i, (i + 1) % 3))
        self._underside()
        return self.shell.solid()

    def _feet(self):
        """The edges round all that stands on the ground, as pairs of points, anticlockwise."""
        stands = lambda k: k is not None and self.layers[k][0].mass.under is None
        return [pair for pair, k in self.sides.items() if stands(k) and not stands(self.sides.get(pair[::-1]))]

    def stretch(self, ends):
        """The numbers of the points along the standing building's outline from one corner to another, anticlockwise."""
        after = dict(self._feet())
        rim = np.array(list(after))
        first, last = (rim[np.linalg.norm(self.points[rim] - p, axis=1).argmin()] for p in ends)
        if max(math.dist(self.points[i], p) for i, p in zip((first, last), ends)) > 0.05:
            raise ValueError(f"{self.shell.name}: the outline has no corner at one of {ends}, but at {self.points[[first, last]].tolist()}")
        path = [first]
        while path[-1] != last:
            path.append(after[path[-1]])
        return path

    def _over(self, centres):
        """What stands over each place of the underside: the number of its open storey, or one of the three marks."""
        found = np.full(len(centres), SOLID)
        for k, zone in enumerate(self.zones):
            found[within(centres, zone.outline)] = k
        for rings, mark in ((self.columns, ON_COLUMN), (self.braces, IN_BRACE)):
            for ring in rings:
                found[within(centres, ring)] = mark
        return found

    def _underside(self):
        """The level at the walls' feet, and the soffits, back walls and columns of the open storeys. It has its own triangles, so that the
        roofs' lines do not cut it, nor its own cut the roofs."""
        edge = np.array(self._feet())
        rings = [*(zone.outline for zone in self.zones), *self.columns, *self.braces]
        lines = [*self.points[edge], *(line for ring in rings for line in closed(ring))]
        points = [tuple(p) for line in lines for p in line]
        found, _, faces, *_ = delaunay_2d_cdt(points, [(2 * i, 2 * i + 1) for i in range(len(lines))], [], 0, 1e-5)
        spots, faces = np.round(np.array([tuple(p) for p in found]), PLACES), np.array(faces)
        wide = np.abs(np.cross(*(np.pad(spots[faces[:, i]] - spots[faces[:, 0]], ((0, 0), (0, 1))) for i in (1, 2)))[:, 2]) > 1e-4
        faces = faces[wide & between(spots[faces].mean(1), self.points[edge[:, 0]], self.points[edge[:, 1]])]
        over = self._over(spots[faces].mean(1))
        sides = {(face[i], face[(i + 1) % 3]): k for k, face in enumerate(faces) for i in range(3)}
        for k, face in enumerate(faces):
            if over[k] >= 0:
                self.shell.add([(*spots[i], self.zones[over[k]].level(spots[i])) for i in face], WHITE, DOWN)
            elif over[k] != IN_BRACE:
                self.shell.add([(*spots[i], LOW) for i in face], DARK, DOWN)
        for pair, k in sides.items():
            other = sides.get(pair[::-1])
            if over[k] < 0 or other is None or over[other] not in (SOLID, ON_COLUMN):
                continue
            zone, ends = self.zones[over[k]], spots[list(pair)]
            look = PANEL if over[other] == ON_COLUMN else zone.back
            wall(self.shell, ends, ([LOW, LOW], [zone.level(p) for p in ends]), (-outward(*ends), (), look))

    def _walls(self, k, side):
        """The walls of one triangle along one side: all that is solid here and not beyond."""
        pair = [self.faces[k][i] for i in side]
        beyond = self.sides.get((pair[1], pair[0]))
        a, b = self.points[pair]
        mine = self._standing(k, side, tuple(pair))
        theirs, near = [], set()
        if beyond is not None:
            other = [list(self.faces[beyond]).index(p) for p in pair]
            theirs = [(layer.low[other], layer.high[other]) for layer in self.layers[beyond]]
            near = {id(layer.mass) for layer in self.layers[beyond]}
        bounds = [[h for layer in some for h in layer[:2]] for some in (mine, theirs)]
        cuts = {0.0, 1.0}
        for p in bounds[0]:
            for q in bounds[1]:
                one, two = p - q
                if one * two < 0 and min(abs(one), abs(two)) > 1e-4:
                    cuts.add(one / (one - two))
        out = outward(a, b)
        for s, t in pairwise(sorted(cuts)):
            part = lambda h, s=s, t=t: np.round([h[0] + x * (h[1] - h[0]) for x in (s, t)], PLACES) if (s, t) != (0.0, 1.0) else h
            ends = [np.round(a + x * (b - a), PLACES) for x in (s, t)]
            for low, high, mass in mine:
                for foot, head in left_over((part(low), part(high)), [(part(p), part(q)) for p, q in theirs]):
                    small = id(mass) in near or (beyond is not None and max(head - foot) < LOW_STEP)
                    look = mass.roof(self.centres[k]) if small else mass.walls
                    self._wall(mass, ends, (foot, head, even(look, out) if id(mass) in near else look), out)

    def _standing(self, k, side, pair):
        """What is solid over a triangle's side: feet, heads and mass of each layer. Over an open storey the lowest begins at its wall's foot."""
        found = [(layer.low[list(side)], layer.high[list(side)], layer.mass) for layer in self.layers[k]]
        if pair in self.open:
            found[0] = (np.full(2, self.open[pair]), *found[0][1:])
        return found

    def _wall(self, mass, ends, piece, out):
        """One upright piece, its feet, heads and look, with all that the mass and the tables put into it."""
        faces = [Cell(-999, 999, rim - RIM_HIGH, rim + 1, mass.walls._replace(tone=1.0)) for rim in mass.rims if abs(max(piece[1]) - rim) < 0.02]
        cells = [*faces, *mass.cells(out, ends), *self.dress(out, ends)]
        for foot, head, look in under_glass(mass, ends, piece):
            wall(self.shell, ends, (foot, head), (out, cells, look))


def even(look, out):
    """A roof's look for a low step in it: shaded nearly as if level. Upright, such steps stood on the roofs as dark wedges, seen from the air (D)."""
    if look.bent and look is not EVEN_ROOF:
        return look
    return look._replace(bent=lambda _: np.array([0.15 * out[0], 0.15 * out[1], 1.0]))


def under_glass(mass, ends, piece):
    """An upright piece, its feet, heads and look, parted along the line up to which its mass has glass there, if it has any."""
    if mass.glass is None:
        return [piece]
    foot, head, look = piece
    line = np.round(np.minimum(head, np.maximum(foot, mass.glass(ends))), PLACES)
    return [part for part in ((foot, line, mass.pane(ends)), (line, head, look)) if max(part[1] - part[0]) > 1e-4]


def left_over(piece, others):
    """The parts of an upright piece, its feet and heads at two ends, that others leave free. None of them cross."""
    pieces = [piece]
    for low, high in others:
        kept = []
        for foot, head in pieces:
            if high.mean() <= foot.mean() + 1e-5 or low.mean() >= head.mean() - 1e-5:
                kept.append((foot, head))
                continue
            if low.mean() > foot.mean() + 1e-5:
                kept.append((foot, low))
            if high.mean() < head.mean() - 1e-5:
                kept.append((high, head))
        pieces = kept
    return [(foot, head) for foot, head in pieces if max(head - foot) > 1e-4]


# ================================================================ the masses of this terminal
def sided(points, side, marks=""):
    """Corners with this side where a point carries a mark, or where marks has no dash for it, and none elsewhere."""
    if marks:
        return [(*p[:2], side._replace(kind=kind) if kind != "-" else None) for p, kind in zip(points, marks, strict=True)]
    return [(*p[:2], side if len(p) > 2 else None) for p in points]


def kinds(points, rim, deck):
    """Corners whose third item is the kind of the side that begins there."""
    return [(*p[:2], Side(p[2], rim, deck) if p[2] != "-" else None) for p in points]


def mirrored(points):
    return [(2 * MIRROR - p[0], *p[1:]) for p in points]


def boxed(u, v, size, turn):
    """The corners of a turned rectangle, and the direction of its length."""
    way = np.array([math.cos(math.radians(turn)), math.sin(math.radians(turn))])
    side = np.array([-way[1], way[0]])
    return [np.array([u, v]) + x * size[0] / 2 * way + y * size[1] / 2 * side for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]


def round_mass(name, centre, rings, pieces, looks):
    """A round roof of straight pieces: rings are radius and height from its wall inward to its middle. Its wall is shaded round."""
    turn = [np.array([math.cos(a), math.sin(a)]) for a in 2 * np.pi * np.arange(pieces) / pieces]
    at = lambda i, ring: (*(np.array(centre) + ring[0] * turn[i % pieces]), ring[1])
    parts = []
    for one, two in pairwise(rings):
        for i in range(pieces):
            corners = [at(i, one), at(i + 1, one), at(i + 1, two), at(i, two)]
            parts.append(facet(corners if two[0] else corners[:3]))
    return Mass(name, [at(i, rings[0])[:2] for i in range(pieces)], parts, looks=looks)


def louvres(centre, middle):
    """The cells of a drum's louvres, a function of a wall: four in a row round an angle."""
    pitch, half = (math.degrees(x / DRUM_RINGS[0][0]) for x in (LOUVRE_WIDE + LOUVRE_POST, LOUVRE_WIDE / 2))
    look = FLUSH_LOOKS["louvre"]._replace(bent=radial(centre))

    def cells(out, ends):
        turn, axis, found = math.degrees(math.atan2(out[1], out[0])), axis_of(*ends), []
        a, way = np.asarray(ends[0]), np.subtract(ends[1], ends[0])
        for k in range(4):
            start, end = (middle + (k - 1.5) * pitch + side * half for side in (-1, 1))
            if abs((start + end) / 2 - turn) > 10:
                continue
            spots = []
            for angle in (start, end):  # where the line from the centre at this angle meets the wall
                ray = np.array([math.cos(math.radians(angle)), math.sin(math.radians(angle))])
                off = a - centre
                spots.append((a + way * (ray[0] * off[1] - ray[1] * off[0]) / (ray[1] * way[0] - ray[0] * way[1]))[axis])
            found.append(Cell(*sorted(spots), *LOUVRE_H, look))
        return found

    return cells


def radial(centre):
    return lambda p: np.array([p[0] - centre[0], p[1] - centre[1], 0.0])


# Shaded as if level. From the runway one sees the far rims over the near ones, and there the step behind a rim, a pixel high, was a row of dots
# beside the paler roof (D).
EVEN_ROOF = Look("roof_grey", bent=lambda p: np.array([0.0, 0.0, 1.0]))
COPING_LOOK = EVEN_ROOF._replace(material="roof_white", tone=tint("roof_white", COPING))


def drums(broken):
    rings = [*DRUM_RINGS[:2], (DRUM_RINGS[1][0] - 0.10, 15.70), (0.0, 15.70)] if "drums" in broken else DRUM_RINGS
    for centre, middle in zip(DRUMS, DRUM_LOUVRES):
        roof = lambda spot, centre=centre: COPING_LOOK if math.dist(spot, centre) > COPING_INNER else EVEN_ROOF
        looks = {"walls": Look("drum_metal", bent=radial(centre)), "cells": louvres(centre, middle), "roof": roof}
        yield round_mass("drum", centre, rings, 16 if "round" in broken else DRUM_PIECES, looks)


def plant():
    for u, v, wide, deep, turn, top in PLANT:
        corners = boxed(u, v, (wide, deep), turn)
        yield Mass("plant", corners, [facet([(*p, top - PLANT_FALL * (i in (1, 2))) for i, p in enumerate(corners)])], looks={"walls": PLANT_SIDE})
    for centre in DOMES:
        rings = [(DOME_RADIUS * math.cos(a), DOME_CURB + DOME_RADIUS * math.sin(a)) for a in np.radians([0, 30, 60])]
        rings.append((0.0, DOME_CURB + DOME_RADIUS))
        ball = Look("canopy_glass", bent=lambda p, c=centre: np.array([p[0] - c[0], p[1] - c[1], p[2] - DOME_CURB]))
        yield round_mass("dome", centre, rings, DOME_PIECES, {"roof": lambda _, ball=ball: ball})


def cut_along_v(outline, v):
    """The parts of an outline before and beyond a v."""
    parts = []
    for side in (-1, 1):
        kept = []
        for a, b in closed([np.array(p, float) for p in outline]):
            if (a[1] - v) * side >= 0:
                kept.append(a)
            if (a[1] - v) * (b[1] - v) < 0:
                kept.append(a + (b - a) * (v - a[1]) / (b[1] - a[1]))
        parts.append(kept)
    return parts


def glass_v(strip, part):
    """The place, up the glass picture, of a part of one of its strips."""
    low, high = GLASS_STRIPS[strip].rows
    return (low + part * (high - low)) / GLASS_SHEET


def fold_glass(ends):
    """The glass under the folded roof. The front pane under the middle sheet has a strip of the picture for itself, with the letters."""
    (first, last), (foot, head) = FRONT_GLASS_U, (FRONT_FOOT, FRONT_HEAD)
    if all(abs(v - FRONT_GLASS_V) < 0.01 and last - 0.01 < u < first + 0.01 for u, v in ends):
        return Look("dark_glass", drawn=lambda p: ((first - p[0]) / (first - last), glass_v("name", (p[2] - foot) / (head - foot))))
    if min(v for _, v in ends) < FRONT_GLASS_V - 0.01:  # the step under the middle sheet, up to 17.7
        foot, head = foot + 3.0, head + 3.0
    # its bars count along u + v, so that both ways have them
    return Look("dark_glass", drawn=lambda p: ((p[0] + p[1]) / FOLD_BAR / GLASS_PANES, OTHER + glass_v("head", (p[2] - foot) / (head - foot))))


def middle_sheet(facets):
    """The middle sheet: it stands on walls behind its front and its two sides, and hangs over the rest with a deep edge that follows its slope.
    Its underside is given at that edge and at the walls."""
    (v0, _), (ridge, top), (front, low) = SHEET_FOLDS[1:]
    right, left = SHEET[2:5], SHEET[5:8][::-1]  # from the back forward
    wall_v, start = FRONT_GLASS_V, right[0][1]
    inner = [(right[0][0] - OVERHANG, start), (right[1][0] - OVERHANG, right[1][1]), (FRONT_GLASS_U[0], wall_v)]
    other = [(FRONT_GLASS_U[1], wall_v), (left[1][0] + OVERHANG, left[1][1]), (left[0][0] + OVERHANG, start)]
    slope = (top - SHEET_FOLDS[1][1]) / (ridge - v0)
    at_edge = lambda v: np.interp(v, (start, ridge, front), (top - slope * (ridge - start) - SIDE_EDGE, top - SIDE_EDGE, low - UPRIGHT_EDGE))
    rise = UNDER_RISES * OVERHANG
    at_front = at_edge(front) + UNDER_RISES * (front - wall_v)
    at_wall = lambda v: np.interp(v, (start, ridge, wall_v), (at_edge(start) + rise, at_edge(ridge) + rise, at_front))
    walls = np.array([*inner, *other], float)

    def under(points):
        a, b = walls[:-1], walls[1:]
        part = np.clip(((points[:, None] - a) * (b - a)).sum(2) / ((b - a) ** 2).sum(1), 0, 1)
        far = np.linalg.norm(points[:, None] - a - part[:, :, None] * (b - a), axis=2).min(1)
        return np.where(far < 0.05, at_wall(points[:, 1]), at_edge(points[:, 1]))

    foot = np.interp(STEP_GLASS_FROM, *zip(*WING_FOLDS))  # the side sheets' height where the glass runs out

    def glass(pair):
        v = np.array([p[1] for p in pair])
        if v.mean() < STEP_GLASS_FROM:
            return np.full(2, LOW)
        return np.full(2, 99.0) if v.mean() > ridge else np.interp(v, (STEP_GLASS_FROM, ridge), (foot, at_wall(ridge)))

    looks = {"roof": lambda _: SHEET_METAL}
    lines = [tuple(np.array([u, STEP_GLASS_FROM]) for u in (-20.0, 20.0))]
    glazed_ = looks | {"glass": glass, "pane": fold_glass, "lines": lines}
    yield Mass("folded roof", SHEET, facets, region=[*SHEET[:3], *inner, *other, SHEET[7]], looks=glazed_)
    ring = [right[0], right[1], right[2], left[2], left[1], left[0], *other[::-1], *inner[::-1]]
    yield Mass("folded roof", SHEET, facets, region=ring, looks=looks | {"walls": EDGE_METAL}, under=under)


def folded(name, outline, facets, front):
    """A side sheet of the folded roof: it stands on walls up to its glass, and hangs over the rest with a deep edge. front is v and height."""
    back, over = cut_along_v(outline, FRONT_GLASS_V)  # one line of glass under all three sheets (S for the sides)
    over = [(math.copysign(WING_FRONT_INNER[math.copysign(1, u)], u), v) if abs(u) < WING_INNER + 0.01 else (u, v) for u, v in over]
    foot = front[1] - UPRIGHT_EDGE
    looks = {"roof": lambda _: SHEET_METAL}
    glass = lambda pair: np.full(2, 99.0 if min(p[1] for p in pair) > FRONT_GLASS_V - 0.01 else LOW)
    yield Mass(name, outline, facets, region=back, looks=looks | {"glass": glass, "pane": fold_glass})
    under = lambda p: foot + UNDER_RISES * (front[0] - p[:, 1])
    yield Mass(name, outline, facets, region=over, looks=looks | {"walls": EDGE_METAL}, under=under)


def folded_roof(broken):
    """The three sheets: the middle one, and on both sides a lower one whose outer part slopes down from a fold."""
    middle = [*SHEET_FOLDS[:3], (SHEET_FOLDS[3][0], SHEET_FOLDS[2][1])] if "sheet" in broken else SHEET_FOLDS
    yield from middle_sheet(folds(middle, (-17.0, 18.0)))
    for side in (1, -1):
        outer = [(side * u, v, h) for u, (v, h) in zip(WING_FOLD_U, WING_FOLDS)]
        inner = [(side * WING_INNER, v, h) for v, h in WING_FOLDS]
        edge = [(side * u, v, h) for u, v, h in WING_EDGE]
        facets = [facet([a, b, d, c]) for (a, b), (c, d) in pairwise(zip(inner, outer))]
        facets += [facet(corners) for corners in (
            (outer[0], edge[0], outer[1]), (outer[1], edge[0], outer[2]), (outer[2], edge[0], edge[1]), (outer[2], edge[1], outer[3]))]  # fmt: skip
        outline = [p[:2] for p in (inner[0], outer[0], *edge, outer[3], inner[3])]
        yield from folded("folded roof", outline, facets, WING_FOLDS[3])


def terraces():
    """The terraces at both ends of the airfield block: a deck behind a low white edge, uprights on it and a rail along their heads."""
    looks = {"roof": lambda _: WHITE, "walls": METAL, "cells": lambda out, ends: [Cell(-999, 999, TERRACE_DECK, TERRACE_DECK + UPRIGHT, WHITE)]}
    white = {"roof": lambda _: WHITE, "walls": WHITE, "cells": lambda out, ends: [Cell(-999, 999, LOW, TERRACE_DECK, METAL)]}
    edge = Side("T", TERRACE_DECK + UPRIGHT, TERRACE_DECK)
    for (u, v), kinds_ in zip(TERRACES, TERRACE_KINDS):
        outer, inner = (u[1], u[0]) if u[0] > 0 else (u[0], u[1])
        way = math.copysign(1.0, inner - outer)
        square = lambda x, y, way=way: rectangle(sorted((x, x + way * UPRIGHT)), (y - UPRIGHT, y))
        side = [square(outer, y) for y in np.arange(v[1], v[0] + 0.5, -UPRIGHT_EVERY[0])]
        front = [square(x, v[1]) for x in outer + way * np.arange(1, 8) * UPRIGHT_EVERY[1] if abs(x) > abs(SLANT_AT_FRONT) + 0.5]
        for ring in side + front:
            yield Mass("upright", ring, [UPRIGHT_TOP], looks=white)
        foot = lambda p: np.full(len(p), UPRIGHT_TOP - UPRIGHT)
        for ring in (rectangle(sorted((outer, outer + way * UPRIGHT)), v), rectangle(sorted((outer, inner)), (v[1] - UPRIGHT, v[1]))):
            yield Mass("rail", ring, [UPRIGHT_TOP], looks=white, under=foot)
        yield Mass("terrace", sided(rectangle(u, v), edge, kinds_), [TERRACE_FALL[2]], looks=looks)


def terminal():
    """What stands behind the kerb: parapet, front hall, airfield block and the lower roofs between and beside them."""
    along_v = lambda v: PARAPET_TOP - PARAPET_FALL * (v - PARAPET_V)
    slope = facet([(u, v, along_v(v)) for u, v in rectangle((-60.0, 60.0), (-3.0, 9.0))])
    kerb = {"walls": KERB_PANEL}
    yield Mass("parapet", PARAPET, [slope], looks=kerb)
    over_recess = rectangle((-RECESS_U, RECESS_U), (PARAPET_V, KERB_V))
    yield Mass("parapet", over_recess, [slope], looks=kerb, under=lambda p: np.full(len(p), PANEL_FOOT))
    lowest = min(h for _, h in HALL_TROUGH)
    yield Mass("front hall", sided(HALL, Side("B", HALL_RIM, lowest), "-B-B"), folds(HALL_TROUGH, (-60.0, 60.0)))
    white = {"roof": lambda _: WHITE, "walls": METAL}
    yield Mass("airfield block", sided(BLOCK, Side("A", BLOCK_RIM, BLOCK_DECK), BLOCK_KINDS), [BLOCK_DECK], looks=white)
    yield from terraces()
    for outline in (SIDE_ROOF, mirrored(SIDE_ROOF)):
        side = Side("A", SIDE_RIM, min(h for _, h in SIDE_RIDGE))
        yield Mass("side roof", sided(outline, side, "-BC-"), folds(SIDE_RIDGE, (-60.0, 60.0)))


def wings():
    """The two wings along the bent kerb: a slope behind the kerb's wall, then a deck that falls a little away from it."""
    for outline in (WING_SOUTH, WING_NORTH):
        k = next(i for i, p in enumerate(outline) if p[2] == "K")
        a, b = (np.array(outline[(k + i) % len(outline)][:2]) for i in (0, 1))
        way = normalised(b - a)
        inward = np.array([-way[1], way[0]]) * np.sign((np.mean([p[:2] for p in outline], axis=0) - a) @ [-way[1], way[0]])
        (d0, h0), (d1, h1) = WING_DECK
        fall = lambda d: h0 + (h1 - h0) * (d - d0) / (d1 - d0)
        deck = facet([(*(a + s * way + d * inward), fall(d)) for s, d in ((-20, d0), (80, d0), (80, 40), (-20, 40))])
        yield Mass("wing", kinds(outline, WING_RIM, h1), [deck])


def high_pieces():
    for name, outline, rim, deck in (
        ("high strip", STRIP_HIGH, STRIP_HIGH_RIM, STRIP_HIGH_DECK), ("high piece", PIECE_HIGH, PIECE_HIGH_RIM, PIECE_HIGH_DECK),
    ):  # fmt: skip
        yield Mass(name, sided(outline, Side("C", rim, deck), "CCCC"), [deck])


def low_roofs():
    looks = {
        "roof": lambda centre: WHITE if centre[1] > YARD_WHITE else GREY_ROOF, "walls": CORNER,
        "lines": [tuple(np.array([u, YARD_WHITE]) for u in (-80.0, 80.0))],
    }
    for outline, deck in ((YARD_SOUTH, YARD_SOUTH_DECK), (YARD_NORTH, YARD_NORTH_DECK)):
        yield Mass("yard", sided(outline, Side("C", YARD_RIM, deck)), [deck], looks=looks)
    yield Mass("court", kinds(COURT_SOUTH, COURT_SOUTH_RIM, COURT_SOUTH_DECK), [COURT_SOUTH_DECK])
    yield Mass("court", kinds(COURT_NORTH, COURT_NORTH_RIM, COURT_NORTH_DECK), [COURT_NORTH_DECK])
    yield Mass("low roof", kinds(LOW_SOUTH, LOW_SOUTH_RIM, LOW_SOUTH_DECK), [LOW_SOUTH_DECK])
    for u, v in LOW_CORNERS:
        yield Mass("low corner", rectangle(u, v), [LOW_CORNERS_TOP], looks={"walls": CORNER})


def pier(broken):
    """Boarding Area D with what stands on it."""
    yield from drums(broken)
    yield from folded_roof(broken)
    boxes = (
        ("box, end part", BOX_END, BOX_END_RIM, BOX_END_DECK, "CCCC"), ("box, middle", BOX_MIDDLE, BOX_MIDDLE_RIM, BOX_MIDDLE_DECK, "CC-C"),
        ("box, sides", BOX_SIDES, BOX_SIDES_RIM, BOX_SIDES_DECK, "CC-C"), ("small box", SMALL_BOX, SMALL_BOX_RIM, SMALL_BOX_DECK, "ACCC"),
        ("turned box", TURNED_BOX, TURNED_BOX_RIM, TURNED_BOX_DECK, "AAAA"),
    )  # fmt: skip
    for name, outline, rim, deck, marks in boxes:
        yield Mass(name, sided(outline, Side("C", rim, deck), marks), [deck])
    yield Mass("small link", rectangle(*SMALL_LINK), [SMALL_LINK_TOP])
    yield Mass("turned box, low part", TURNED_LOW, [TURNED_LOW_TOP])
    yield Mass("pier", kinds(PIER, PIER_RIM, PIER_DECK), [PIER_DECK], looks={"roof": lambda _: EVEN_ROOF})


def soffit(outline):
    """The underside of a walkway: it rises a little from the outer walls inward, so that it turns away from every eye over it."""
    a = np.asarray(outline, float)
    b = np.roll(a, -1, axis=0)

    def under(points):
        off = points[:, None] - a
        part = np.clip((off * (b - a)).sum(2) / ((b - a) ** 2).sum(1), 0, 1)
        far = np.linalg.norm(off - part[:, :, None] * (b - a), axis=2).min(1)
        return OPEN_BELOW + SOFFIT_RISE * np.minimum(1, far / SOFFIT_REACH)

    return under


def walkways():
    """The walkway past the tower and the corridors in the north, open below. The strip by the tower stands on the ground but for its north end."""
    white = {"roof": lambda _: WHITE, "walls": WALK}
    a, b = (np.array(p) for p in (STRIP[2], STRIP[1]))
    end, inner = a + STRIP_OPEN * normalised(b - a), by_east_wall(*(np.array(STRIP[3]) + STRIP_OPEN * normalised(b - a)))
    corners = sided(STRIP, Side("C", STRIP_RIM, STRIP_DECK), "CCC-")
    yield Mass("strip", corners, [STRIP_DECK], region=[end, a, STRIP[3], inner], looks=white)
    opened = [STRIP[0], STRIP[1], end, inner]
    yield Mass("strip", corners, [STRIP_DECK], region=opened, looks=white, under=soffit(opened))
    yield Mass("low end", LOW_END, [LOW_END_TOP], looks=white, under=soffit(LOW_END))
    for name, outline, kind, rim, deck in (
        ("walkway", WALKWAY, "C", WALK_RIM, WALK_DECK), ("link", LINK, "C", LINK_RIM, LINK_DECK),
        ("corridor", CORRIDOR, "E", CORRIDOR_RIM, WALK_DECK),
    ):  # fmt: skip
        yield Mass(name, sided(outline, Side(kind, rim, deck)), [deck], looks=white, under=soffit([p[:2] for p in outline]))


def on_path(path, s):
    """The place so far along a line of straight pieces, its direction there, and the way to its left, which is into the building."""
    for a, b in pairwise(np.asarray(path, float)):
        long = math.dist(a, b)
        if s <= long + 1e-6:
            way = (b - a) / long
            return a + s * way, way, np.array([-way[1], way[0]])
        s -= long
    raise ValueError(f"{path[0]}: the line is {s:.1f} m too short")


def square_on(path, s, behind, wide):
    """The outline of a square column that stands so far behind a wall."""
    spot, way, inward = on_path(path, s)
    middle = spot + (behind + wide / 2) * inward
    return [tuple(np.round(middle + wide / 2 * (x * way + y * inward), PLACES)) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]


def walkway_columns():
    """The columns under walkway, link and corridor. Each ends inside what it carries."""
    for path, first, every, last in WALK_COLUMNS:
        for s in np.arange(first, last, every):
            yield Mass("column", square_on(path, s, WALK_COLUMN_BEHIND, WALK_COLUMN), [OPEN_BELOW + 0.5])


# ================================================================ before the kerb
def before_kerb(front, beside):
    """A line along the whole kerb, from the north wing's end to the south wing's: at a v along the front, so many metres before the wings' walls."""
    ends, bends = [], []
    for k, line in enumerate(WING_KERBS):
        a, b = (np.array(p, float) for p in line)
        way = normalised(b - a)
        a, b = (p + beside * np.array([way[1], -way[0]]) + s * KERB_SHORT * way for p, s in ((a, 1), (b, -1)))
        ends.append((a, b)[k])
        bends.append(a + (front - a[1]) / way[1] * way)
    return [tuple(np.round(p, PLACES)) for p in (ends[0], *bends, ends[1])]


def under_kerb(broad, top, looks, foot=None):
    """A mass along the kerb from a line before it, v along the front and metres before the wings, to a line inside the walls."""
    ring = [*before_kerb(*broad), *before_kerb(KERB_V + 0.45, -0.60)[::-1]]
    return Mass("under the kerb", ring, [top], looks=looks, under=foot and (lambda p: np.full(len(p), foot)))


def canopy():
    """Both parts of the glass canopy, which falls toward the wall, and the arms that carry it."""
    (v0, v1), (h0, h1) = CANOPY_V, CANOPY_TOP
    height = lambda v: h0 + (h1 - h0) * (v - v0) / (v1 - v0)
    falling = lambda drop: facet([(u, v, height(v) - drop) for u, v in rectangle((-60, 60), (-9, 2))])
    glass, steel = {"roof": lambda _: CANOPY_ABOVE, "walls": DOME_GLASS, "below": CANOPY_BELOW}, {"roof": lambda _: STEEL_LOOK, "walls": STEEL_LOOK}
    for u in CANOPY_U:
        yield Mass("canopy", rectangle(u, CANOPY_V), [falling(0)], looks=glass, under=lambda p: height(p[:, 1]) - CANOPY_THICK)
    under = lambda p: height(p[:, 1]) - CANOPY_THICK - ARM_HIGH
    for u in ARMS:
        reach = rectangle((u - ARM_WIDE / 2, u + ARM_WIDE / 2), (v0 + 0.10, KERB_V))
        yield Mass("canopy arm", reach, [falling(CANOPY_THICK / 2)], looks=steel | {"below": STEEL_LOOK}, under=under)


def kerb():
    """What hangs and stands before the kerb's walls: ledge, canopy, the pavement slab, its columns, and the dark wall under it."""
    white, (edge, back) = {"roof": lambda _: WHITE, "walls": WHITE}, LEDGE_TOP
    ring = rectangle((-RECESS_U, RECESS_U), LEDGE_V)
    yield Mass("ledge", ring, [facet([(*p, h) for p, h in zip(ring, (edge, edge, back, back))])], looks=white,
               under=lambda p: np.full(len(p), PANEL_FOOT))  # fmt: skip
    yield from canopy()
    paved = {"roof": lambda _: PAVED, "walls": PAVED, "below": DARK}
    yield under_kerb((SLAB_FRONT, SLAB_BESIDE), SLAB_TOP, paved, SLAB_TOP - SLAB_THICK)
    head = SLAB_TOP - SLAB_THICK / 2
    for a, b in pairwise(before_kerb(SLAB_FRONT, SLAB_BESIDE)):
        count = round(math.dist(a, b) / KERB_COLUMN_EVERY)
        for k in range(count):
            place_ = square_on((a, b), (k + 0.5) * math.dist(a, b) / count, KERB_COLUMN_BEHIND, KERB_COLUMN)
            yield Mass("kerb column", place_, [head], looks={"walls": STEEL_LOOK})
    yield under_kerb((DARK_FRONT, DARK_BESIDE), head, {"walls": DARK})


def turned(middle, radii, start, end):
    """Corners on an ellipse from one angle to another, in degrees."""
    angles = np.radians(np.linspace(start, end, max(1, round(abs(end - start) / LETTER_TURN)) + 1))
    return [(middle[0] + radii[0] * math.cos(a), middle[1] + radii[1] * math.sin(a)) for a in angles]


def arches(stems):
    """The outline of an n or an m, whose stems begin at these places: square feet, round heads, a notch where an arch leaves its stem."""
    foot, ring = 0.21, [(0.0, 0.0)]
    for near_, far in pairwise(stems):
        inner = (far - near_ - foot) / 2
        ring += [(near_ + foot, 0.0), *turned((far - inner, 0.545 - inner), (inner, inner), 180, 0), (far, 0.0)]
    ring.append((stems[-1] + foot, 0.0))
    for near_, far in reversed(list(pairwise(stems))):
        top, last = (near_ + far + foot) / 2 + 0.095, far == stems[-1]
        ring += turned((top, 0.46), (far + foot - top, 0.255), 0 if last else 40, 90) + turned((top, 0.46), (top - near_ - 0.16, 0.255), 90, 140)[1:]
    return [*ring, (0.20, 0.624), (0.20, 0.70), (0.0, 0.70)]


def letter_shapes():
    """Each letter's width and outlines, in capitals' heights from its lower left corner: anticlockwise, and clockwise where it is a hole. The 2 is
    0.83 high (M: the table in the art review of run 3, read on the photo of 2 June 2025)."""
    e_ring = [*turned((0.34, 0.35), (0.34, 0.37), -7.8, 339.4), *turned((0.345, 0.255), (0.125, 0.13), 344, 180), (0.22, 0.30)]
    a_ring = [
        (0.43, 0.0), (0.62, 0.0), *turned((0.325, 0.47), (0.295, 0.25), 0, 175.4), *turned((0.32, 0.47), (0.095, 0.095), 168, 0), (0.415, 0.43),
        *turned((0.22, 0.205), (0.22, 0.225), 90, 300), (0.43, 0.065),
    ]  # fmt: skip
    r_ring = [
        (0.0, 0.0), (0.21, 0.0), *turned((0.44, 0.36), (0.23, 0.17), 180, 90), *turned((0.44, 0.46), (0.26, 0.25), 90, 140), (0.20, 0.621),
        (0.20, 0.70), (0.0, 0.70),
    ]  # fmt: skip
    two = [
        (0.0, 0.0), (0.58, 0.0), (0.58, 0.14), (0.26, 0.14), *turned((0.285, 0.56), (0.285, 0.27), -35, 180),
        *turned((0.285, 0.56), (0.095, 0.11), 180, -35), (0.0, 0.15),
    ]  # fmt: skip
    stem = lambda low, high: rectangle((0.0, 0.21), (low, high))
    return {
        "T": (0.83, [[(0.305, 0), (0.525, 0), (0.525, 0.83), (0.83, 0.83), (0.83, 1), (0, 1), (0, 0.83), (0.305, 0.83)]]),
        "e": (0.68, [e_ring, turned((0.325, 0.44), (0.115, 0.125), 180, 0)]),
        "r": (0.44, [r_ring]), "m": (1.12, [arches((0.0, 0.455, 0.91))]), "n": (0.65, [arches((0.0, 0.44))]),
        "i": (0.21, [stem(0.0, 0.70), stem(0.83, 1.0)]), "l": (0.21, [stem(0.0, 1.0)]),
        "a": (0.62, [a_ring, [(0.41, 0.11), *turned((0.315, 0.205), (0.095, 0.095), 270, 90), (0.41, 0.30)]]), "2": (0.58, [two]),
    }  # fmt: skip


def winding(points, a, b):
    """How often edges from each a to its b run round each of many places anticlockwise: once in a letter's metal, never in its holes."""
    x, y = points[:, :1], points[:, 1:]
    up, down = (a[:, 1] <= y) & (b[:, 1] > y), (a[:, 1] > y) & (b[:, 1] <= y)
    with np.errstate(divide="ignore", invalid="ignore"):
        left = x < a[:, 0] + (y - a[:, 1]) * (b[:, 0] - a[:, 0]) / (b[:, 1] - a[:, 1])
    return ((up & left).astype(int) - (down & left)).sum(1)


def standing_out(name, rings):
    """A flat shape on the slate band, as thick as it stands out: all that its rings run round anticlockwise."""
    start, end = np.concatenate(rings), np.concatenate([np.roll(ring, -1, axis=0) for ring in rings])
    first = np.cumsum([0, *(len(ring) for ring in rings)])
    edges = [(at + i, at + (i + 1) % len(ring)) for at, ring in zip(first, rings) for i in range(len(ring))]
    points, _, faces, *_ = delaunay_2d_cdt([tuple(p) for p in start], edges, [], 0, 1e-6)
    points = np.array([tuple(p) for p in points])
    faces = [tuple(f) for f in faces if winding(points[list(f)].mean(0)[None], start, end)[0] > 0]
    solid, at = Solid(name), lambda i, v: place(points[i][0], v, points[i][1])
    sides, (near_, far) = {side for f in faces for side in closed(f)}, (KERB_V - NAME_PROUD, KERB_V + 0.03)
    for v, facing in ((near_, (0, -1, 0)), (far, (0, 1, 0))):
        for corner in faces:
            solid.face([at(i, v) for i in corner], "roof_white", facing=facing)
    for a, b in ((a, b) for a, b in sides if (b, a) not in sides):  # its rim, with the shape on its left
        way = points[b] - points[a]
        solid.face([at(a, near_), at(b, near_), at(b, far), at(a, far)], "roof_white", facing=(way[1], 0, -way[0]))
    return solid


def terminal_name():
    """The terminal's name in the slate band: letters, and a disc in which the 2 is cut out."""
    shapes, letters, at = letter_shapes(), [], NAME_START
    for letter, gap in zip(NAME, (*NAME_GAPS, 0.0), strict=True):
        wide, rings = shapes[letter]
        letters += [NAME_HIGH * np.array(ring) + (at, NAME_FOOT) for ring in rings]
        at += NAME_HIGH * (wide + gap)
    (wide, (digit,)), turn = shapes["2"], 2 * np.pi * np.arange(48) / 48
    digit = NAME_HIGH * (np.array(digit) - (wide / 2 - NAME_DIGIT_ASIDE, 0.83 / 2)) + NAME_DISC_AT
    disc = NAME_DISC_AT + NAME_DISC * np.column_stack([np.cos(turn), np.sin(turn)])
    return standing_out("name", letters), standing_out("name", [disc, digit[::-1]])


def masses(broken):
    """All of them, the higher before the lower where they lie over one another."""
    return [*walkway_columns(), *plant(), *high_pieces(), *terminal(), *pier(broken), *wings(), *low_roofs(), *walkways(), *kerb()]


# ================================================================ what the tables put into the walls
def bands(broken):
    """All bands. The break "panels" gives the north tip the south tip's closed panels, mirrored."""
    if "panels" not in broken:
        return BANDS
    long = BANDS[1].length
    return BANDS[0], BANDS[1]._replace(closed=tuple((long - b, long - a) for a, b in SOUTH_TIP_CLOSED[::-1])), *BANDS[2:]


def round_corner(band, end, others):
    """The way from a wall's first or second corner to the corner of its glass, where the glass goes on round it into the next wall, else None."""
    spot, open_at = band.line[end], lambda one, e: all(min(abs(x - e * one.length) for x in shut) > 0.01 for shut in one.closed)
    for other in others:
        if other.row == band.row and math.dist(other.line[1 - end], spot) < 0.02 and open_at(band, end) and open_at(other, 1 - end):
            return band.deep * (band.inward + other.inward) / (1 + band.inward @ other.inward)
    return None


def glazing(band, others):
    """Where a band's glass begins and ends along its wall: all that no end, closed stretch or post takes."""
    long, half = band.length, POST_WIDE / 2
    posts = np.arange(band.posts, long - 1, band.posts) if band.posts else ()
    shut = [*band.closed, *((x - half, x + half) for x in posts)]
    for end, reach in ((0, (0.0, END_POST)), (1, (long - END_POST, long))):
        if round_corner(band, end, others) is None and not any(min(abs(x - end * long) for x in pair) < 0.01 for pair in band.closed):
            shut.append(reach)
    reached, found = 0.0, []
    for start, stop in sorted([*shut, (long, long)]):
        if start - reached > NARROW:
            found.append((reached, start))
        reached = max(reached, stop)
    return found


BAR_LINES = tuple(bar_lines())


def bays_of(band, start, end):
    """How many bays a stretch of glass has."""
    return max(1, round((end - start) / band.bar))


def light_runs():
    """For every stretch of the rows that are lit in runs: at which of its bays each run begins, and the page of its light."""
    rng, found, count = np.random.default_rng(699), {}, 0
    (least, most), rows = RUN_BAYS, [band for band in BANDS if band.row in RUN_ROWS]
    for band, (start, end) in ((row, pane) for row in rows for pane in glazing(row, BANDS)):
        at, bays, runs = 0, bays_of(band, start, end), []
        while at < bays:
            left = bays - at
            runs.append((at, WARMER if count % RUN_WARM == 1 else USUAL))
            at += left if left <= most else min(int(rng.integers(least, most + 1)), left - least)
            count += 1
        found[band.line, band.row, start] = runs
    return found


RUNS = light_runs()


def glazed(band, start, end):
    """Dark glass whose bars stand evenly from its start. The picture has five panes side by side; where a stretch begins in it differs."""
    bay, first = (end - start) / bays_of(band, start, end), round(7 * start) % GLASS_PANES
    a, way, (low, high), (least, most) = np.array(band.line[0], float), band.way, band.row, band.take
    across = lambda p: (first + ((p[:2] - a) @ way - start) / bay) / GLASS_PANES
    up = lambda p: glass_v(band.strip, least + (most - least) * min(1.0, max(0.0, (p[2] - low) / (high - low))))
    on_page = lambda page: Look("dark_glass", drawn=lambda p: (across(p), page + up(p)))
    runs = RUNS.get((band.line, band.row, start))
    if not runs:
        return on_page(ROW_PAGES.get(band.row, USUAL))
    return on_page(USUAL)._replace(runs=(lambda p: (p[:2] - a) @ way, [(start + bay * k, on_page(page)) for k, page in runs]))


class Part(NamedTuple):
    """What the tables put into one wall: from and to in metres from its first corner, foot and head; sunk is as in a Cell."""

    line: tuple
    reach: tuple
    row: tuple
    look: Look
    sunk: tuple = ()


def dressing(broken):
    """The function that gives a piece of wall its cells out of BANDS and FLUSH."""
    parts, all_ = [Part(*row[:3], FLUSH_LOOKS[row.look]) for row in FLUSH], bands(broken)
    for band in all_:
        for start, end in glazing(band, all_):
            turned = round_corner(band, 0, all_) if start < 0.01 else None, round_corner(band, 1, all_) if end > band.length - 0.01 else None
            parts.append(Part(band.line, (start, end), band.row, glazed(band, start, end), (band.deep * band.inward, *turned)))
    lines = [(np.array(part.line[0], float), normalised(np.subtract(part.line[1], part.line[0]))) for part in parts]

    def cells(out, ends):
        axis, spots, found = axis_of(*ends), np.asarray(ends, float), []
        for part, (a, way) in zip(parts, lines):
            off = spots - a
            s = off @ way
            if np.abs(off[:, 0] * way[1] - off[:, 1] * way[0]).max() > 0.01 or s.min() > part.reach[1] - 1e-6 or s.max() < part.reach[0] + 1e-6:
                continue
            if part.sunk and part.sunk[0] @ out[:2] > 0:
                continue
            (x0, x1), sunk = (a[axis] + s * way[axis] for s in part.reach), part.sunk
            if x0 > x1:
                x0, x1, sunk = x1, x0, sunk and (sunk[0], sunk[2], sunk[1])
            found.append(Cell(x0, x1, *part.row, part.look, sunk))
        return found

    return cells


# ================================================================ under the walls: soffits, floors, columns and braces
def offset(path, by):
    """A line so many metres to the left of another: a point for each of its corners. A side that would run backwards there is left out."""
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
        if min(ahead) > MERGED:
            return [np.round(p, PLACES) for p in corners]
        kept.pop(int(np.argmin(ahead)))


def without_stubs(corners):
    """The corners of a stretch of the pier's outline but for those of the stubs' blunt ends."""
    tips = np.array([p for pair in blunt_ends() for p in pair])
    return [p for p in corners if np.linalg.norm(tips - p, axis=1).min() > 0.02]


def open_storey(plan, number, foot):
    """Cuts one open storey into the building, with its columns and braces, and returns its dark floor."""
    path = plan.stretch(foot.ends)
    places = plan.points[path]
    turns = [abs(normalised(b - a) @ [[0, 1], [-1, 0]] @ normalised(c - b)) > 1e-3 for a, b, c in zip(places, places[1:], places[2:])]
    corners = [places[0], *(p for p, turn in zip(places[1:], turns) if turn), places[-1]]
    straight = without_stubs(corners)
    zone = Zone([tuple(p) for p in [*places, *offset(straight, foot.deep)[::-1]]], places, foot.height, foot.deep, BACK_LOOKS[foot.back])
    plan.zones.append(zone)
    plan.open |= dict.fromkeys(pairwise(path), foot.height)
    if foot.deep > COLUMN_BEHIND + COLUMN:
        plan.columns += pier_columns(straight)
        for line, _, braces in FRONT_LEGS:
            for s in braces:
                brace(plan, zone, on_path(line, s))
    return storey_floor(number, offset(corners, FLOOR_OUT), offset(straight, foot.deep + 0.01))


def pier_columns(corners):
    """The outlines of the pier's columns: by the film under the head's front, even everywhere else, and one under each stub."""
    found = [square_on(line, s, COLUMN_BEHIND, COLUMN) for line, columns, _ in FRONT_LEGS for s in columns]
    found += [square_on(line, s, BEHIND_BRACE, COLUMN) for line, _, braces in FRONT_LEGS for s in braces]
    for a, b in pairwise(corners):
        if any(all(min(math.dist(p, q) for q in line) < 0.05 for p in (a, b)) for line, *_ in FRONT_LEGS) or math.dist(a, b) < 8:
            continue
        count = max(1, round(math.dist(a, b) / COLUMN_EVERY))
        found += [square_on((a, b), (k + 0.5) * math.dist(a, b) / count, COLUMN_BEHIND, COLUMN) for k in range(count)]
    found += [square_on(line, math.dist(*line) / 2, STUB_COLUMN, COLUMN) for line in blunt_ends()]
    return found


def brace(plan, zone, place_):
    """Two struts that lean from one head outward to the ground, open at the top, where the soffit joins them. place_ is its middle on the wall's
    face, the wall's direction and the way inward."""
    spot, way, inward = place_
    at = lambda x, d: np.round(spot + x * way + d * inward, PLACES)
    point = lambda x, h, d: (*at(x, d), zone.level(at(x, d)) if h is None else h)
    (top, h_out, bottom, h_in), (far, near_, low) = BRACE_HEAD, BRACE_LEG
    sides = [(top, None), (top, h_out), (far, low), (far, BRACE_FOOT), (near_, BRACE_FOOT), (near_, low), (bottom, h_in)]
    head = [(-top, None), (-top, h_out), (-bottom, h_in), (bottom, h_in), (top, h_out), (top, None)]
    leg, foot = [(top, h_out), (bottom, h_in), (near_, low), (far, low)], [(far, low), (near_, low), (near_, BRACE_FOOT), (far, BRACE_FOOT)]
    mirror = lambda piece: [(-x, h) for x, h in piece]
    for d, out in ((BRACE_DEEP[0], -inward), (BRACE_DEEP[1], inward)):
        for piece in (head, leg, mirror(leg), foot, mirror(foot)):
            plan.shell.plain([point(x, h, d) for x, h in piece], PANEL, (*out, 0))
    for side in (1, -1):
        for (x0, h0), (x1, h1) in pairwise(sides):
            a, b, c, d = (point(side * x, h, deep) for x, h, deep in (
                (x0, h0, BRACE_DEEP[0]), (x1, h1, BRACE_DEEP[0]), (x1, h1, BRACE_DEEP[1]), (x0, h0, BRACE_DEEP[1])))  # fmt: skip
            along_, up = side * (x1 - x0), b[2] - a[2]
            plan.shell.plain([a, b, c, d], PANEL, normalised([*(-side * up * way), side * along_]))
    plan.shell.add([point(x, h_in, deep) for x, deep in rectangle((-bottom, bottom), BRACE_DEEP)], PANEL, DOWN)
    plan.braces.append([tuple(at(x, deep)) for x, deep in rectangle((-top, top), BRACE_DEEP)])


def stepped(line):
    """A line's points with more between them, so that none lies farther from the next than a floor's piece is long."""
    found = [np.round(a + (b - a) * k / n, PLACES) for a, b in pairwise(np.asarray(line, float))
             for n in (math.ceil(math.dist(a, b) / FLOOR_PIECE),) for k in range(n)]  # fmt: skip
    return [*found, np.asarray(line[-1], float)]


def storey_floor(number, front, back):
    """The dark floor of an open storey, falling outward: without it the satellite picture's white roof edge would lie in the shade."""
    shell, low = Shell("floor"), LOW + 0.03 * (number + 2)
    lines = (stepped(front), FLOOR_H[0]), (stepped(back)[::-1], FLOOR_H[1])
    ring = [(*p, floor_level(*p, over)) for line, over in lines for p in line]
    shell.add(ring, DARK, UP)
    shell.add([(u, v, low) for u, v, _ in ring], DARK, DOWN)
    for a, b in closed(ring):
        shell.add([(*a[:2], low), (*b[:2], low), b, a], DARK, outward(a, b))
    return shell.solid()


def build(broken):
    plan = Plan("terminal 2", masses(broken), dressing(broken))
    floors = [open_storey(plan, number, foot) for number, foot in enumerate(FEET)]
    behind = DARK_FRONT + 0.01, DARK_BESIDE - 0.01
    floors.append(storey_floor(len(FEET), before_kerb(SLAB_FRONT + FLOOR_OUT, SLAB_BESIDE - FLOOR_OUT), before_kerb(*behind)))
    solids, tally = [plan.solid(), *floors, *terminal_name()], defaultdict(int)
    for solid in solids:
        for _, material, *_ in solid.triangles:
            tally[material] += 1
    print("TRIANGLES", sum(tally.values()), dict(tally))
    return to_object("terminal 2", solids, make_materials())


# ================================================================ pictures and materials
def line_at(distance, half, pixels):
    """How much of a line covers a pixel whose middle lies so far from the line's; pixels to the unit of both lengths."""
    return np.clip((half - distance) * pixels + 0.5, 0, 1)


def letter_lines(letter):
    """The middle lines of a letter's strokes in a plain wide sans-serif, in capitals' heights from its lower left corner, and its width."""
    s = SIGN_STROKE / 2
    wide = {"S": 0.77, "A": 0.98, "N": 0.87, "F": 0.64, "R": 0.77, "C": 0.87, "I": SIGN_STROKE, "O": 1.00}[letter]
    turn = lambda x, y, rx, ry, start, end: [(x + rx * np.cos(a), y + ry * np.sin(a)) for a in np.radians(np.linspace(start, end, 61))]
    r, t, middle = wide - s, 1 - s, wide / 2
    up, down, bowl = (t - 0.515) / 2, (0.515 - s) / 2, (t - 0.42) / 2
    lines = {
        "S": [turn(middle, 0.515 + up, middle - s * 1.5, up, 28, 270) + turn(middle, s + down, middle - s, down, 90, -152)],
        "O": [turn(middle, 0.5, middle - s, 0.51 - s, 0, 360)], "C": [turn(0.525, 0.5, 0.525 - s, 0.51 - s, 42, 318)],
        "A": [[(s, s), (middle, t), (r, s)], [(wide * 0.21, 0.31), (wide * 0.79, 0.31)]], "N": [[(s, s), (s, t), (r, s), (r, t)]],
        "F": [[(s, s), (s, t), (r, t)], [(s, 0.49), (wide * 0.92 - s, 0.49)]],
        "R": [[(s, s), (s, t), (wide * 0.52, t), *turn(wide * 0.52, 0.42 + bowl, r - wide * 0.52, bowl, 90, -90), (s, 0.42)],
              [(wide * 0.55, 0.42), (r, s)]],
        "I": [[(s, s), (s, t)]],
    }  # fmt: skip
    return lines[letter], wide


def sign_strokes():
    """The sign's strokes as straight pieces, from x and y to x and y in metres; the space between letters makes it as wide as asked."""
    high = SIGN_ROW[1] - SIGN_ROW[0]
    drawn = [([], SIGN_BLANK) if c == " " else letter_lines(c) for c in SIGN]
    space, x, pieces = (SIGN_WIDE / high - sum(wide for _, wide in drawn)) / (len(SIGN) - 1), 0.0, []
    for lines, wide in drawn:
        for line in lines:
            points = (np.array(line) + (x, 0)) * high
            pieces.append(np.hstack([points[:-1], points[1:]]))
        x += wide + space
    return np.concatenate(pieces)


def sign_cover(x, y):
    """How much of each pixel the sign covers. x and y are the pixels' middles in metres from its lower left corner."""
    far, half = np.full((len(y), len(x)), np.inf), SIGN_STROKE * (SIGN_ROW[1] - SIGN_ROW[0]) / 2
    for x0, y0, x1, y1 in sign_strokes():
        near = np.flatnonzero((x > min(x0, x1) - 2 * half) & (x < max(x0, x1) + 2 * half))
        px, py = np.meshgrid(x[near], y)
        way = np.array([x1 - x0, y1 - y0])
        part = np.clip(((px - x0) * way[0] + (py - y0) * way[1]) / max(way @ way, 1e-12), 0, 1)
        far[:, near] = np.minimum(far[:, near], np.hypot(px - x0 - part * way[0], py - y0 - part * way[1]))
    return line_at(far, half, 1 / abs(x[1] - x[0]))


def strip_bars(strip, up, wide, tall):
    """How much of each pixel of a strip is a bar, in a picture so many pixels wide, in which the strip is so many rows high. up is the pixels'
    part of the strip's height, one for each row."""
    across = (np.arange(wide) + 0.5) / wide * GLASS_PANES % 1
    bars = line_at(np.minimum(across, 1 - across), strip.bar / 2 / strip.pane, wide / GLASS_PANES)[None, :] * np.ones((len(up), 1))
    for level in strip.levels:
        bars = np.maximum(bars, line_at(np.abs(up[:, None] - level / strip.high), strip.bar / 2 / strip.high, tall))
    return bars


def front_bars(strip, up, wide, tall):
    """The same for the one pane under the folded roof's front, whose upper level bar stands in some panes only."""
    across = (np.arange(wide) + 0.5) / wide * FRONT_PANES
    bars = line_at(np.abs(across - np.round(across)), strip.bar / 2 / strip.pane, wide / FRONT_PANES)[None, :] * np.ones((len(up), 1))
    for level, panes in FRONT_LEVELS:
        cover = line_at(np.abs(up - (level - FRONT_FOOT) / strip.high), strip.bar / 2 / strip.high, tall)
        bars = np.maximum(bars, cover[:, None] * np.isin(across.astype(int), list(panes)))
    return bars


def sign_shown(up, wide):
    """How much of each pixel of the front pane's strip the letters behind it cover."""
    x = (np.arange(wide) + 0.5) / wide * (FRONT_GLASS_U[0] - FRONT_GLASS_U[1])
    return sign_cover(x - (FRONT_GLASS_U[0] - SIGN_MIDDLE - SIGN_WIDE / 2), FRONT_FOOT + up * GLASS_STRIPS["name"].high - SIGN_ROW[0])


def glass_face(up):
    """The glass itself, darker at the sill."""
    foot, head = textures.rgb("#161C20"), textures.rgb("#2A3338")
    return foot + (head - foot) * up[:, None, None] * np.ones((1, GLASS_SHEET, 1))


def draw_glass():
    """The strips of dark glass one over the other, and what is left of the reflection on each pixel."""
    colour, shine = np.zeros((GLASS_SHEET, GLASS_SHEET, 3)), np.ones((GLASS_SHEET, GLASS_SHEET))
    pane = (np.arange(GLASS_SHEET) / GLASS_SHEET * GLASS_PANES).astype(int)
    varied = (1 + 0.10 * (np.random.default_rng(699).random(GLASS_PANES) - 0.5))[pane][None, :, None]
    for name, strip in GLASS_STRIPS.items():
        low, high = strip.rows
        rows = slice(max(low - GUTTER, 0), min(high + GUTTER, GLASS_SHEET))
        up = np.clip((np.arange(GLASS_SHEET)[rows] + 0.5 - low) / (high - low), 0, 1)
        if name == "slot":
            colour[rows], shine[rows] = textures.rgb(SLOT_PAINT), SLOT_SHINE
            continue
        face, bars = glass_face(up), (front_bars if name == "name" else strip_bars)(strip, up, GLASS_SHEET, high - low)
        if name == "name":
            shown = sign_shown(up, GLASS_SHEET)
            face, shine[rows] = textures.blend(face, textures.rgb(SIGN_PAINT), shown), 1 - (1 - SHINE_LEFT) * np.maximum(bars, shown)
        else:
            face, shine[rows] = face * varied, 1 - (1 - SHINE_LEFT) * bars
        colour[rows] = textures.blend(face, textures.rgb(strip.paint), bars)
    return colour, shine


def pane_fall(part):
    """How strong a pane's light is at a part of its height, beside its middle: strongest at the head, where the lamps are."""
    return (PANE_FOOT_LIGHT + (1 - PANE_FOOT_LIGHT) * part) / ((1 + PANE_FOOT_LIGHT) / 2)


def draw_glass_light(light):
    """The glass's light: a page for each entry of PAGES, from the bottom up, each laid out as the glass's own picture, bars dark."""
    wide, high = LIGHT_SHEET
    page_high, varied = high // len(PAGES), np.array(PANES_VARY)[(np.arange(wide) * GLASS_PANES) // wide][None, :, None]
    middles = np.arange(page_high) + 0.5
    for number, strips_ in enumerate(PAGES):
        for name, level in strips_.items():
            strip = GLASS_STRIPS[name]
            low, top = (row * page_high / GLASS_SHEET for row in strip.rows)
            rows = np.flatnonzero((middles > low - 1.5) & (middles < top + 1.5))
            up = np.clip((middles[rows] - low) / (top - low), 0, 1)
            glow = pane_fall(up)[:, None, None] * level * (np.ones((1, wide, 1)) if name in ("name", "slot") else varied)
            if name == "name":
                glow = textures.blend(glow, LETTER_LIGHT, sign_shown(up, wide))
            bars = 0.0 if name == "slot" else (front_bars if name == "name" else strip_bars)(strip, up, wide, top - low)[..., None]
            light[number * page_high + rows] = glow * (1 - bars)


def draw_light():
    """All light at night in one picture, from the bottom up: the glass's pages, and in the rows they leave free drums, edges, canopy and walls."""
    wide, high = LIGHT_SHEET
    light, across = np.zeros((high, wide, 3)), (np.arange(wide) + 0.5) / wide
    draw_glass_light(light)
    rows = {name: slice(*ends) for name, ends in LIGHT_ROWS.items()}
    part = np.clip((((across + 0.03) % 1 - 0.28) / 0.2 - DRUM_FADE[0]) / (DRUM_FADE[1] - DRUM_FADE[0]), 0, 1)  # a drum's middle lies at 0.25
    drum = (SOFT + (FLOODED - SOFT) * part * part * (3 - 2 * part)) * ((across < 0.5) | (across > 0.97))  # the rest is dark, for the louvres
    light[rows["drums"]] = drum[None, :, None] * FLOODLIGHT
    light[rows["edges"]] = FLOODED * (across > 0.5)[None, :, None] * FLOODLIGHT
    bay = across * CANOPY_PANES % 1
    glass = 1 - line_at(np.minimum(bay, 1 - bay), CANOPY_JOINT / 2 / KERB_BAY, wide / CANOPY_PANES)
    for name, level in zip(("canopy below", "canopy above"), CANOPY_LIGHT):
        light[rows[name]] = glass[None, :, None] * level
    steps = np.repeat(np.arange(WALL_PAGES), (LIGHT_ROWS["walls"][1] - LIGHT_ROWS["walls"][0]) // WALL_PAGES)
    light[rows["walls"]] = WALL_STEP * steps[:, None, None] * FLOODLIGHT
    return textures.to_srgb(light)


def draw_panels(size, uprights, levels, joint, metres):
    """A tile of wall panels, by which their paint is multiplied: joints at parts of its width and height. It wraps both ways."""
    (wide, (upright, flat)), (across, high) = joint, metres
    side = np.max([textures.line(size, size * x, wide / 2 / across * size, 1.0) for x in uprights], axis=0)
    level = np.max([textures.line(size, size * y, wide / 2 / high * size, 1.0) for y in levels], axis=0)
    return 1 - np.maximum((1 - upright) * side[None, :], (1 - flat) * level[:, None])[..., None] * np.ones(3)


def draw_sheet():
    """Ribs, seams and blades side by side, each a level pattern that repeats up the sheet, and a plain column."""
    up = (np.arange(SHEET_HIGH) + 0.5) / SHEET_HIGH * SHEET_TIMES % 1
    columns = [np.where(up < part, tone, 1.0) for part, tone in SHEET_TONES.values()] + [np.ones(SHEET_HIGH)]
    pixels = np.concatenate([np.tile(c[:, None, None], (1, SHEET_WIDE // len(columns), 3)) for c in columns], axis=1)
    return textures.to_srgb(pixels)


def png(pixels):
    """An 8-bit PNG with alpha, from rows from the top down. Nothing is multiplied by the alpha."""
    high, wide, _ = pixels.shape
    rows = np.hstack([np.zeros((high, 1), np.uint8), pixels.reshape(high, -1)])  # each row begins with its filter, none
    parts = (b"IHDR", struct.pack(">IIBBBBB", wide, high, 8, 6, 0, 0, 0)), (b"IDAT", zlib.compress(rows.tobytes(), 9)), (b"IEND", b"")
    return b"\x89PNG\r\n\x1a\n" + b"".join(
        struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data)) for kind, data in parts
    )


def dull_bars(path):
    """Takes most of the glass's reflection off its bars, letters and slots: the alpha of its picture, which the file then names as its
    specularTexture too. Blender's exporter cannot write that."""
    tree, blocks = glb._take_apart(path)
    made = next(m for m in tree["materials"] if m["name"] == "dark_glass")
    texture = made["pbrMetallicRoughness"]["baseColorTexture"]
    number = tree["textures"][texture["index"]]["source"]
    sheet = np.dstack([glb.Glb(path).picture(number), draw_glass()[1]])[::-1]  # both have their lowest row first, a PNG its highest
    block_ = tree["images"][number]["bufferView"]
    blocks[block_] = png(np.round(sheet * 255).astype(np.uint8))
    tree["bufferViews"][block_]["byteLength"] = len(blocks[block_])
    made["extensions"]["KHR_materials_specular"]["specularTexture"] = dict(texture)
    glb._put_together(path, tree, blocks)


def place_light(path):
    """Tells the file where each material's light lies in the one picture of it: a scale and a shift that the app can do without, so the file does not
    demand them."""
    tree, blocks = glb._take_apart(path)
    for name, ((times, aside), (part, over)) in LIGHT_PLACES.items():
        made = next(m for m in tree["materials"] if m["name"] == name)
        moved = {"offset": [aside, 1 - over - part], "scale": [times, part]}  # glTF counts from the top
        made["emissiveTexture"]["extensions"] = {"KHR_texture_transform": moved}
    tree["extensionsUsed"] = sorted({*tree["extensionsUsed"], "KHR_texture_transform"})
    glb._put_together(path, tree, blocks)


def make_materials():
    panels = draw_panels(TILE, (0.25, 0.75), (0,), TILE_JOINT, (TILE_BARS * BAR_EVERY, TILE_HIGH))
    levels = np.arange(KERB_TILE_ROWS) / KERB_TILE_ROWS
    kerb_ = draw_panels(KERB_TILE, (0,), levels, KERB_JOINT, (KERB_BAY, KERB_ROW * KERB_TILE_ROWS))
    sheet = textures.image("sheet", draw_sheet())
    pictures = {
        "dark_glass": textures.image("dark_glass", draw_glass()[0]), "panel_grey": textures.image("panels", panels),
        "slate": textures.image("kerb_panels", kerb_), **dict.fromkeys(("roof_metal", "drum_metal", "dark_gap"), sheet),
    }  # fmt: skip
    lights = dict.fromkeys((*LIGHT_PLACES, "canopy_glass"), {"glow_image": textures.image("light", draw_light())})
    lights["metal_dark"] = {"glow": METAL_LIGHT * FLOODLIGHT}
    return {
        name: textures.material(name, colour, rough, base=pictures.get(name), reflection=reflection, tint=(shade,) * 3, **lights.get(name, {}))
        for name, (colour, rough, reflection, shade) in MATERIALS.items()
    }


# ================================================================ gates
CAB, CAB_H, CROWN_HIDES = (112.8, -27.3), (63.43, 63.47), 205.0  # the cab's eye with flattening on and off; nearer the tower's crown hides all (D)
AIRFIELD_EYES = (250.0, 1230.0, 15.0), (250.0, 1230.0, 60.0)
SQUARE = 0.8  # from the runway only walls that face it within 37 degrees count, and not the small boxes on the roofs
SMALL_HEADS = {row[-1] for row in PLANT} | {DOME_CURB, UPRIGHT_TOP, UPRIGHT_TOP - UPRIGHT}
OUTLINES = (
    PIER, BLOCK, YARD_SOUTH, YARD_NORTH, WALKWAY, CORRIDOR, LINK, STRIP, BOX_SIDES, BOX_END, SMALL_BOX, WING_SOUTH, WING_NORTH, STRIP_HIGH,
    PIECE_HIGH, COURT_SOUTH, SIDE_ROOF, mirrored(SIDE_ROOF),
)  # fmt: skip
LEFT_FROM_RUNWAY = {  # walls, by the way they face and their place, behind which a level piece lies: a few faint dots at most in the app (still 13)
    (45, 229.3), (51, 206.3), (67, 81.6),  # the first metres after a corner, where the fall behind the next wall runs along the sight
    (90, 56.4),  # the terrace's edge, which has no rim
}  # fmt: skip
BY_A_CORNER = 2.0  # so near to one the sight passes through the last of the wall and meets the edge of the next one behind it
DRUMS_LEFT = "the runway at h 60"  # from there one looks along the drums' cones, which fall as steeply as the sight does; the app shows a few dots
SHARP = 1663  # pixels: the focal length of the app's 60 degree view
EXTENT = (-117.0, -44.1, LOW), (151.4, 267.1, 23.35)  # gate 3
RIMS = {  # gate 4
    (0, 0.1): 21.48, (0, 62.9): 20.12, (35.2, 95): 10.87, (0, 258.0): 10.87, (18.1, 95): 13.90, (9.6, 95): 16.80, (0, 140.2): 16.80,
    (57, 61.8): 11.55, (60.35, -16.7): 14.05,
}  # fmt: skip
DECKS = {  # gate 5
    (10, 20): 19.96, (45, 11): 14.65, (10, 53): 19.67, (55, 50): 14.90, (28, 95): 10.02, (14, 95): 12.79, (0, 130): 16.40, (0, 174): 15.55,
    (0, 243): 10.00, (65, 240): 10.00, (88, -6): 15.45, (-66, 22): 15.08, (85, 10): 5.20,
}  # fmt: skip
FOLDED = {(0, 218.8): 18.50, (0, 205): 17.15, (0, 226): 16.90, (24, 212): 14.75, (-24, 212): 14.75, (24, 226): 14.20}  # gate 6
LOUVRES_SEEN, DRUM_SEEN = ((34, 42, 50, 58), (124, 131, 138, 145)), (0, 200)  # gate 7: angles
JOINT_GAP = 0.015, 0.025  # gate 8
CANOPY_AT, CANOPY_GONE, BARE = (30, -30), 0, 0.75  # gate 15: u with a canopy and without; a bar has less than this part of the glass's light
PAINTS = {  # where a ray starts, its way, the material it meets and the finished colour there, away from joints and bars
    "pale wall": ((60, 95.9, 9.0), (-1, 0, 0), "panel_grey", "#C3C6C8"), "rim over it": ((60, 95.9, 10.75), (-1, 0, 0), "panel_grey", "#D3D4D0"),
    "walkway": ((130, 7.0, 5.5), (-0.7, -0.7, 0), "panel_grey", "#A2A5A7"), "low corner": ((85, 45, 9.0), (-1, 0, 0), "panel_grey", "#B0B3B5"),
    "kerb panel": ((1.7, -5, 18.1), (0, 1, 0), "slate", "#B9C2CC"), "slate band": ((1.7, -5, 14.8), (0, 1, 0), "slate", "#5E646C"),
    "north corner's foot": ((-90, 50, 2.5), (1, 0, 0), "slate", "#2E3A4C"), "ledge": ((10, -0.5, 30), DOWN, "roof_white", "#DCDBD6"),
    "pavement": ((10, -7.5, 30), DOWN, "roof_white", "#7E7F80"), "canopy": ((10.9, -3, 12), DOWN, "canopy_glass", "#A6B2AD"),
    "airfield block": ((0, 80, 19.4), (0, -1, 0), "metal_dark", "#7F8285"), "its roof": ((10, 53, 40), DOWN, "roof_white", "#DCDBD6"),
    "front hall's roof": ((10, 20, 40), DOWN, "roof_grey", "#9C978D"), "terrace wall": ((52, 44.5, 17), (-1, 0, 0), "wood", "#8A6B54"),
    "folded roof": ((0.5, 210, 40), DOWN, "roof_metal", "#B4BABD"), "south drum": ((46.7, 240, 13.05), (0, -1, 0), "drum_metal", "#C3C5C6"),
    "folded roof's upright edge": ((0.5, 240, 15.2), (0, -1, 0), "roof_metal", "#C3C6C8"),
    "south drum's coping": ((56.9, 223, 40), DOWN, "roof_white", COPING), "its slope inward": ((56.8, 223, 40), DOWN, "roof_white", COPING),
    "north drum's cone": ((-55.8, 223, 40), DOWN, "roof_grey", "#9C978D"), "long box's slot": ((30, 100, 11.6), (-1, 0, 0), "dark_glass", SLOT_PAINT),
}  # fmt: skip
TIPS_SEEN = (  # gate 10: metres along each wall at which glass and closed panels stand
    ("south tip's front", TIP_LINES[0], (2, 15, 28, 36), (5, 32.5)), ("north tip's front", TIP_LINES[1], (1, 15, 34), (4, 28)),
    ("middle front", HEAD_BANDS[2].line, (8, 30), (16.6,)),
)  # fmt: skip
GLOWING = "canopy_glass", "dark_glass", "drum_metal", "metal_dark", "panel_grey", "roof_metal"  # gate 17
DARK_PAINTS = "roof_white", "roof_grey", "slate", "wood"  # gate 17: wherever PAINTS looks at one of these, it is dark at night
LIGHTS = {  # gate 17: where a ray starts, its way, and the light it must find, in parts of FLOODLIGHT
    "pier's taper": ((37.1, 126.8, 9.0), (-0.865, -0.5, 0), FLOODED), "pier's long side": ((60, 95.9, 9.0), (-1, 0, 0), SOFT),
    "head's front": ((0, 280, 9.5), (0, -1, 0), FLOODED), "head toward the cab": ((54, 197, 9.5), (-1, 1, 0), SOFT),
    "small box": ((30, 175, 13), (-1, 0, 0), FLOODED), "end part": ((30, 135, 13), (-1, 0, 0), FLOODED),
    "long box": ((30, 90, 12.7), (-1, 0, 0), SOFT), "walkway": ((130, 7.0, 5.5), (-0.7, -0.7, 0), WALKWAY_LIT),
    "low corner, darker as its paint": ((69.9, 62.1, 9.0), (-0.38, -0.92, 0), 0.036), "a stub's door, the same": ((30, 143.2, 6), (-1, 0, 0), 0.0093),
    "airfield block": ((0, 80, 19.4), (0, -1, 0), METAL_LIGHT), "drum toward the airfield": ((46.7, 240, 13.05), (0, -1, 0), FLOODED),
    "drum toward the cab": ((46.7, 209, 13.05), (0, 1, 0), SOFT), "folded roof's upright edge": ((0.5, 240, 15.2), (0, -1, 0), FLOODED),
    "folded roof": ((0.5, 210, 40), DOWN, 0), "plant on the head": ((32.0, 250, 10.6), (0, -1, 0), 0), "dome": ((0.5, 80.8, 40), DOWN, 0),
    "undercroft": ((12.3, 262, 2.5), (0, -1, 0), 0), "foot of a column": ((36.5, 86.4, 2.0), (-1, 0, 0), 0),
}  # fmt: skip
WALK_ACROSS = (85.0, 45.0), (0.968, 0.25)  # gate 13: a place under the walkway and the way across it
OPEN_SEEN = (  # gate 14: walls of the pier and a place between two legs of each
    ("the head's front", HEAD_BANDS[2].line, 12.3), ("the pier's south side", PIER_BANDS[0].line, 15.5), ("its north side", PIER_BANDS[7].line, 15.5),
    ("the south tip's front", TIP_LINES[0], 20.0),
)  # fmt: skip


class Gates:
    def __init__(self, path):
        self.model = glb.Glb(path)
        self.report, self.probe, self.parts = measure.Report(), measure.Probe(self.model), measure.shells(self.model)
        self.look = measure.Look(self.model)
        self.corners = self.model.corners + ORIGIN
        across = np.cross(self.corners[:, 1] - self.corners[:, 0], self.corners[:, 2] - self.corners[:, 0])
        self.normals = across / np.maximum(np.linalg.norm(across, axis=1, keepdims=True), 1e-12)

    def met(self, start, way, reach=1000.0):
        """The first face a ray meets, in the brief's numbers: its place, its material and its triangle."""
        hit = self.probe.hit(np.asarray(start, float) - ORIGIN, way, reach)
        return (hit[0] + ORIGIN, hit[1], hit[2]) if hit else (np.full(3, -99.0), None, None)

    def down(self, u, v, start=40.0):
        return float(self.met((u, v, start), DOWN)[0][2])

    def paint(self):
        self.report.at_most("2 vertex colours over 1", int((self.model.colours > 1 + 1e-6).sum()), 0)
        trees = [BVHTree.FromPolygons(c.reshape(-1, 3).tolist(), np.arange(3 * len(c)).reshape(-1, 3).tolist())
                 for c in (self.corners[part["triangles"]] for part in self.parts)]  # fmt: skip
        main_ = max(range(len(trees)), key=lambda i: len(self.parts[i]["triangles"]))
        loose = [i for i in range(len(trees)) if i != main_ and not trees[i].overlap(trees[main_])]
        self.report.near(f"16 pieces that float free, of {len(trees)} closed shapes", len(loose), 0, 0)
        glass = self.model.uvs[self.model.material == self.model.material_named("dark_glass")]
        self.report.at_least("glass: its places on the picture spread, across", float(np.ptp(glass[..., 0])), 1.0)
        rows = {strip: (glass_v(strip, 0), glass_v(strip, 1)) for strip in GLASS_STRIPS}
        up = (1 - glass[..., 1].mean(1)) % 1  # the file counts from the top; whole numbers name pages
        lost = int((~np.any([(up > low) & (up < high) for low, high in rows.values()], axis=0)).sum())
        self.report.near("glass: triangles outside every strip of the picture", lost, 0, 0)

    def extent(self):
        p = self.corners.reshape(-1, 3)
        for name, got, wanted in zip(("u from", "v from", "lowest", "u to", "v to", "highest"), (*p.min(0), *p.max(0)), (*EXTENT[0], *EXTENT[1])):
            self.report.near(f"3 {name}", got, wanted, 0.10)

    def heights(self):
        for gate, table in (("4 rim", RIMS), ("5 deck", DECKS), ("6 folded roof", FOLDED)):
            for (u, v), h in table.items():
                self.report.near(f"{gate} at {u}, {v}", self.down(u, v), h, 0.10)
        ridge = SHEET_FOLDS[2][0]
        front = (self.model.material == self.model.material_named("roof_metal")) & (self.normals[:, 2] > 0.3)
        front &= (self.corners[:, :, 1].min(1) > ridge - 0.01) & (np.abs(self.corners[:, :, 0]).max(1) < 16.1)
        front &= self.corners[:, :, 2].max(1) > SHEET_FOLDS[3][1] - 0.01
        self.report.at_least("6 faces of the middle sheet behind its ridge", int(front.sum()), 1)
        for h in CAB_H:
            towards = ((np.array([*CAB, h]) - self.corners[front].mean(1)) * self.normals[front]).sum(1)
            self.report.at_most(f"6 of these, seen from the cab at h {h}", int((towards > 0).sum()), 0)

    def base_at(self, start, way):
        """What a ray meets: the material and its finished colour in linear light."""
        point, name, t = self.met(start, way)
        return name, self.look.base((point - ORIGIN, name, t)) if name else np.zeros(3)

    def finished(self):
        for name, (start, way, material, colour) in PAINTS.items():
            met, base = self.base_at(start, way)
            off = measure.farthest(base, textures.rgb(colour)) if met == material else 999
            self.report.at_most(f"paint of {name}: farthest channel, of 255, from {colour} on {material}, met {met}", float(off), 3)

        shine = next(m for m in self.model.materials if m["name"] == "dark_glass")["extensions"]["KHR_materials_specular"]
        self.report.near("18 glass, how much it reflects", shine.get("specularFactor", 1.0), 0.3, 0.001)
        off = max(abs(x - 7.667) for x in shine.get("specularColorFactor", (1.0, 1.0, 1.0)))
        self.report.near("18 glass, the farthest channel of its reflection's colour from 7.667", off, 0, 0.001)

    def folded_edges(self):
        """The middle sheet's edge along its slope, and the glass under it, behind it by the overhang; then the front glass and its letters."""
        for u in (-10.7, 0.0, 11.5):
            point, met, _ = self.met((u, 240, 14.0), (0, -1, 0))
            self.report.near(f"6 v of the front glass at u {u}", point[1] if met == "dark_glass" else -99, FRONT_GLASS_V, 0.05)
        pane = (FRONT_GLASS_U[0] - FRONT_GLASS_U[1]) / FRONT_PANES
        places = [u for u in np.arange(12.3, -11.5, -0.02) if 0.1 < (FRONT_GLASS_U[0] - u) % pane < pane - 0.1]  # beside the upright bars
        pale = [u for u in places if measure.lightness(self.base_at((u, 240, SIGN_ROW[1] - 0.45), (0, -1, 0))[1]) > 50]
        for end, got, side in (("first", max(pale), 1), ("last", min(pale), -1)):
            self.report.near(f"letters: u of the {end} one's edge", float(got), SIGN_MIDDLE + side * SIGN_WIDE / 2, 0.25)
        for name, side, face in (("south", 1, SHEET[2][0]), ("north", -1, -SHEET[7][0])):
            for h, wanted, u in ((17.6, "roof_metal", face), (16.4, "dark_glass", face - OVERHANG)):
                point, met, _ = self.met((side * 30, 215, h), (-side, 0, 0))
                self.report.near(f"6 {name} side of the middle sheet, u of the {wanted} at h {h}", side * point[0] if met == wanted else -99, u, 0.05)

    def round_drums(self):
        radius = DRUM_RINGS[0][0]
        for name, centre, seen in zip(("south", "north"), DRUMS, LOUVRES_SEEN):
            way = lambda angle: np.array([math.cos(math.radians(angle)), math.sin(math.radians(angle)), 0.0])
            look = lambda angle, h, centre=centre, way=way: self.met([*centre, h] + 14 * way(angle), -way(angle), 10)
            off = [math.dist(look(angle, 14.5)[0][:2], centre) - radius for angle in np.arange(24) * 15 + 1.25]
            self.report.at_most(f"7 {name} drum, farthest of 24 places from its radius", max(map(abs, off)), 0.03)
            dark = lambda angle, look=look: self._is_louvre(*look(angle, 12.7)[1:])
            self.report.near(f"7 {name} drum, louvres met", sum(dark(angle) for angle in seen), len(seen), 0)
            plain = sum(look(angle, 12.7)[1] == "drum_metal" and not dark(angle) for angle in DRUM_SEEN)
            self.report.near(f"7 {name} drum, its metal met", plain, len(DRUM_SEEN), 0)

    def joints(self):
        """All three models in one frame."""
        tower, other = (self._beside(name, there) for name, there in (("tower.glb", TOWER), ("terminal-1.glb", TERMINAL_1)))
        for name, (corners, normals), reach, steepest in (("the tower's base", tower, 60, 0.1), ("Terminal 1", other, 75, 9)):
            near = (np.linalg.norm(corners[:, :, :2] - (130, -20), axis=2).min(1) < reach) & (corners[:, :, 2].min(1) < 16)
            near &= np.abs(normals[:, 2]) < steepest  # of the tower's base only the walls: its roof lies as high as the strip's beside it
            self.report.note(f"8 faces of {name} looked at", int(near.sum()))
            shared = [t for t, n in zip(corners[near], normals[near]) if self._in_plane(t, n)]
            self.report.near(f"8 faces of {name} in whose plane a face of this model lies", len(shared), 0, 0)
            if shared:
                self.report.note(f"8 where, {name}", [np.round(t.mean(0), 2).tolist() for t in shared[:8]])
        (x0, y0), (x1, y1) = TOWER_EAST
        gaps = {"north": [], "east": []}
        for x in np.arange(-23.5, 11.8, 1.7):
            gaps["north"].append(self._gap((x, TOWER_NORTH), (0, 1)))
        for part in np.linspace(0.01, 0.985, 24):
            gaps["east"].append(self._gap((x0 + part * (x1 - x0), y0 + part * (y1 - y0)), (1, 0)))
        for wall_, found in gaps.items():
            self.report.at_least(f"8 {wall_} wall of the tower's base: least gap", min(found), JOINT_GAP[0])
            self.report.at_most(f"8 {wall_} wall of the tower's base: widest gap", max(found), JOINT_GAP[1])
        point, name, _ = self.met((142.5, -40.5, 30), DOWN)  # the brief's 143, -41 lies 0.2 m beyond the outline it gives
        self.report.near("8 elevation of the white roof at 142.5, -40.5", point[2] + ELEVATION if name == "roof_white" else -99, 13.05, 0.02)
        a, b = (TERMINAL_1.there(*p)[1] for p in LOW_END[-2:])
        ends = [self.met((*TERMINAL_1.here(LOW_END_U[0] - 0.03, a + part * (b - a)), 30), DOWN)[0][2] for part in (0.05, 0.5, 0.95)]
        self.report.near("8 the low end lies over the end of Terminal 1's roof: lowest of 3 places", min(ends), LOW_END_TOP, 0.02)

    @staticmethod
    def _beside(file, there):
        """The faces of a neighbour in the brief's numbers, and their normals."""
        found = glb.Glb(REPO / "scenery" / AIRPORT / file).corners
        corners = np.dstack([there.zero + found[:, :, :2] @ there.turn, found[:, :, 2] + there.height])
        across = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])
        return corners, across / np.maximum(np.linalg.norm(across, axis=1, keepdims=True), 1e-12)

    def _gap(self, spot, way):
        """From a place on a wall of the tower's base, in its own X and Y, how far this model's wall stands before it."""
        start, out = np.array(TOWER.here(*spot)), np.array(way) @ TOWER.turn
        point, _, t = self.met([*start, 4.9], [*out, 0], 2)  # over the open storeys and under the lowest roof
        return math.dist(point[:2], start) if t is not None else 9.0

    def _in_plane(self, face, normal, gap=0.015):
        """Whether a face of this model lies in the plane of another's and beside it."""
        alike = np.abs(self.normals @ normal) > 0.9995
        close = (np.abs((self.corners - face[0]) @ normal) < gap).all(1)
        meets = ((self.corners.min(1) < face.max(0) - 0.01) & (self.corners.max(1) > face.min(0) + 0.01))
        flat = np.abs(normal) > 0.9  # along its own normal a face has no width
        return bool((alike & close & (meets | flat).all(1)).any())

    def dashes(self):
        """No upward face close behind a wall may be seen so nearly edge-on that the app draws it through the wall."""
        runway = [(f"the runway at h {eye[2]:.0f}", [eye], 0.0, SQUARE) for eye in AIRFIELD_EYES]
        looks = [("the cab", [(*CAB, h) for h in CAB_H], CROWN_HIDES, 0.0), *runway]
        for name, eyes, hidden, square in looks:
            found, looked = defaultdict(list), 0
            for eye in map(np.array, eyes):
                for spot, facing in self._wall_heads(eye, hidden, square):
                    looked += 1
                    line = round(math.degrees(math.atan2(facing[1], facing[0]))), round(float(facing[:2] @ spot[:2]), 1), round(float(spot[2]), 2)
                    found[line] += [(eye[2], *spot, *bad[2:]) for bad in self._behind(eye, spot)]
            corners = np.array([p[:2] for outline in OUTLINES for p in outline], float)
            beside = lambda bad: np.linalg.norm(corners - bad[1:3], axis=1).min() < BY_A_CORNER
            self.report.note(f"9 {name}: places within {BY_A_CORNER} m of a corner, left", int(sum(beside(b) for bad in found.values() for b in bad)))
            found = {line: kept for line, bad in found.items() if (kept := [b for b in bad if not beside(b)])}
            left = {line for line in found if square and (line[:2] in LEFT_FROM_RUNWAY or (line[2] == DRUM_RINGS[0][1] and name == DRUMS_LEFT))}
            self.report.note(f"9 {name}: walls left on purpose (way, place, head)", sorted(left))
            self.report.at_least(f"9 places on wall heads seen from {name}", looked, 100)
            if found:
                where = [[line, len(bad), np.round(bad[0], 3).tolist()] for line, bad in found.items()]
                self.report.note(f"9 {name}: wall (way, place, head), places, the first (eye, u, v, h, face, metres behind, angle, limit)", where)
            self.report.near(f"9 walls through which a dash would show from {name}, but for those left", len(found) - len(left), 0, 0)

    def _wall_heads(self, eye, hidden, square):
        """Points along the level heads of the outer walls that an eye sees, one every 2 m or less, and the way each wall faces."""
        towards = ((eye - self.corners.mean(1)) * self.normals).sum(1)
        for t in np.flatnonzero((np.abs(self.normals[:, 2]) < 0.1) & (towards > 0) & (self.corners[:, :, 2].max(1) > 1)):
            face = self.corners[t]
            head = face[face[:, 2] > face[:, 2].max() - 1e-3]
            far = eye[:2] - head.mean(0)[:2]
            if len(head) != 2 or math.dist(*head) < 0.05 or np.linalg.norm(far) < hidden or self.normals[t][:2] @ normalised(far) < square:
                continue
            if square and any(abs(head[0][2] - h) < 0.06 for h in SMALL_HEADS):
                continue
            count, off = int(math.dist(*head) / 2) + 1, self.normals[t]
            if self.met(head.mean(0) + 0.5 * off + [0, 0, 0.03], -off, 0.55)[1]:
                continue  # the wall goes on over this row of it
            for part in (np.arange(count) + 0.5) / count:
                spot = head[0] + part * (head[1] - head[0])
                sight = spot + 0.03 * self.normals[t] - [0, 0, 0.02] - eye
                if self.met(eye, sight, np.linalg.norm(sight) - 0.01)[1] is None:
                    yield spot, self.normals[t]

    def _behind(self, eye, spot):
        """The upward faces hidden behind one point of a wall's head: place, how far behind it, the angle to the sight and its limit."""
        flat = spot[:2] - eye[:2]
        far = math.hypot(*flat)
        slope, way = (eye[2] - spot[2]) / far, flat / far
        for back in np.arange(0.1, 4.0, 0.1):
            u, v = spot[:2] + back * way
            point, _, t = self.met((u, v, spot[2] - slope * back - 1e-3), DOWN, 30)
            if t is None or self.normals[t][2] < 0.02 or self._is_sill(t):
                continue
            sight = eye - point
            angle, limit = self.normals[t] @ sight / np.linalg.norm(sight), np.linalg.norm(sight) / (2 * SHARP * back)
            before = point + (back + 0.05) * np.array([*-way, slope])
            if 0 < angle < limit and self.met(before, point - before, 0.09)[1]:  # the wall reaches down to the line of sight
                yield (*point, back, angle, limit)

    def _is_sill(self, t):
        """Whether a face is the sill of a sunk pane, which falls outward and is seen, going by its place and its fall."""
        (low, *_, high), feet = np.sort(self.corners[t][:, 2]), {band.row[0] for band in BANDS}
        return self.normals[t][2] > 0.9 and high - low > SILL_FALL - 0.01 and any(abs(low - h) < 0.01 and high < h + SILL_FALL + 0.01 for h in feet)

    def _face_of_wall(self, line, s, h):
        """The paint of a wall at a place along it and a height, how far that lies behind the wall's line, from whichever side it is seen, and the
        triangle."""
        a, way = np.array(line[0], float), normalised(np.subtract(line[1], line[0]))
        for inward in (np.array([-way[1], way[0]]), np.array([way[1], -way[0]])):
            point, name, t = self.met((*(a + s * way - 0.5 * inward), h), (*inward, 0), 1.0)
            if name:
                return name, float((point[:2] - a) @ inward), t
        return None, -99.0, None

    def _on_wall(self, line, s, h):
        return self._face_of_wall(line, s, h)[:2]

    def _is_louvre(self, name, t):
        """Whether a face is a louvre's: it has the drums' paint, darker by its tone."""
        return name == "drum_metal" and self.model.colours[t].max() < 0.75

    def _wrong(self, name, spots, wanted):
        """Reports the places at which a wall, given as line, metres along it and height, does not show a paint."""
        missed = [(tuple(np.round(line[0], 1).tolist()), round(float(s), 1), h) for line, s, h in spots if self._on_wall(line, s, h)[0] != wanted]
        self.report.near(f"{name}: of {len(spots)} places without {wanted} {missed[:4]}", len(missed), 0, 0)

    def storeys(self):
        """Gates 10 to 13: the brief's own places, then every run of glass and every gap between two by the tables."""
        for name, line, glass, shut in TIPS_SEEN:
            self._wrong(f"10 {name} at h 6.5", [(line, s, 6.5) for s in glass], "dark_glass")
            self._wrong(f"10 {name}, closed at h 6.5", [(line, s, 6.5) for s in shut], "panel_grey")
            self._wrong(f"10 {name} at h 4.3 and 9.5", [(line, s, h) for s in (*glass, *shut) for h in (4.3, 9.5)], "panel_grey")
        for h, wanted in ((6.4, "dark_glass"), (5.0, "panel_grey"), (8.0, "panel_grey")):
            met = [self.met((side * 60, v, h), (-side, 0, 0))[1] for side in (1, -1) for v in (100, 120, 160)]
            self.report.near(f"11 pier's band at h {h}: of 6 places without {wanted}", sum(m != wanted for m in met), 0, 0)
        runs, gaps, missed = [], [], []
        for band in BANDS:
            panes = glazing(band, BANDS)
            runs += [(band, sum(pane) / 2, sum(band.row) / 2) for pane in panes]
            gaps += [(band.line, (a[1] + b[0]) / 2, sum(band.row) / 2) for a, b in pairwise(panes)]
        for band, s, h in runs:
            name, deep = self._on_wall(band.line, s, h)
            right = name == "dark_glass" and abs(deep - band.deep) < 0.02
            missed += [] if right else [(np.round(band.line[0], 1).tolist(), round(float(s), 1), name)]
        self.report.near(f"10 to 13 runs of glass missed of {len(runs)} {missed[:5]}", len(missed), 0, 0)
        shown = [spot for spot in gaps if self._on_wall(*spot)[0] == "dark_glass"]
        self.report.near(f"10 to 13 gaps between two runs that show glass, of {len(gaps)} {shown[:4]}", len(shown), 0, 0)

    def flush(self):
        """Gate 12, and doors, wood, frame and openings: each lies level with its wall, and slots and louvres end where they should."""
        counts = defaultdict(int)
        for row in FLUSH:
            middle, h, wanted = sum(row.reach) / 2, row.row[1] - 0.1, FLUSH_LOOKS[row.look].material
            name, deep, t = self._face_of_wall(row.line, middle, h)
            alone = row.look in ("slot", "bright slot", "louvre")
            wanted = wanted if row.look != "louvre" or self._is_louvre(name, t) else "a louvre's tone"
            beyond = [self._on_wall(row.line, s, h)[0] for s in (row.reach[0] - 0.3, row.reach[1] + 0.3)] if alone else []
            counts[row.look] += name == wanted and abs(deep) < 0.02 and all(b == "panel_grey" for b in beyond)
        for look, count in (
            ("slot", 3), ("bright slot", 1), ("louvre", 5), ("wood", 2), ("opening", 6), ("frame", 1), ("door", 7), ("slate", 3), ("tall slate", 1),
            ("kerb panel", 2),
        ):  # fmt: skip
            self.report.near(f"12 {look}: how many lie in their walls", counts[look], count, 0)

    def light(self, start, way):
        """The light at night of the face a ray meets, linear, read through the scale and shift the file gives the picture; and its material."""
        point, name, t = self.met(start, normalised(np.array(way, float)))
        if not name:
            return np.full(3, -9.0), None
        made = self.model.materials[self.model.material[t]]
        factor, picture = np.array(made.get("emissiveFactor", (0, 0, 0)), float), made.get("emissiveTexture")
        if picture is None:
            return factor, name
        moved = picture.get("extensions", {}).get("KHR_texture_transform", {})
        u, v = np.linalg.lstsq(np.column_stack(self.model.corners[t]), point - ORIGIN, rcond=None)[0] @ self.model.uvs[t]
        u, v = np.array([u, v]) * moved.get("scale", (1, 1)) + moved.get("offset", (0, 0))  # as stored, v runs from the picture's top down
        drawn = self.look.pictures[self.model.json["textures"][picture["index"]]["source"]]
        return factor * drawn[int((1 - v) % 1 * drawn.shape[0]), int(u % 1 * drawn.shape[1])], name

    def lights(self):
        """Gate 17: what glows at night, what does not, and how much."""
        glows = lambda m: "emissiveTexture" in m or max(m.get("emissiveFactor", (0,))) > 0
        found = sorted(m["name"] for m in self.model.materials if glows(m))
        self.report.near(f"17 materials that glow {found}", int(found == sorted(GLOWING)), 1, 0)
        for name, (start, way, wanted) in LIGHTS.items():
            light, met = self.light(start, way)
            self.report.at_most(f"17 {name}: farthest from {wanted}, on {met}", float(np.abs(light - wanted * FLOODLIGHT).max()), 0.0015)
        dark = [self.light(start, way)[0].max() for start, way, material, _ in PAINTS.values() if material in DARK_PAINTS]
        self.report.near(f"17 roofs, kerb panel, slate and wood, the most light on {len(dark)}", float(max(dark)), 0, 0)
        spots = [((*centre, 12.7), angle) for centre, seen in zip(DRUMS, LOUVRES_SEEN) for angle in seen]
        ways = [np.array([math.cos(math.radians(angle)), math.sin(math.radians(angle)), 0.0]) for _, angle in spots]
        read = [self.light(np.array(spot) + 14 * way, -way) for (spot, _), way in zip(spots, ways)]
        read += [self._wall_light(row.line, sum(row.reach) / 2, sum(row.row) / 2) for row in FLUSH if row.look == "louvre"]
        self.report.near(f"17 louvres met, of {len(read)}", sum(name == "drum_metal" for _, name in read), 13, 0)
        self.report.near("17 louvres, the most light on one", float(max(light.max() for light, _ in read)), 0, 0)
        for name, spot, way, wanted in (("below", (10.2, -3, 7.0), UP, CANOPY_LIGHT[0]), ("above", (10.2, -3, 12), DOWN, CANOPY_LIGHT[1])):
            light, met = self.light(spot, way)
            self.report.at_most(f"17 canopy from {name}, on {met}: farthest from its light", float(np.abs(light - wanted).max()), 0.01)

    def _wall_light(self, line, s, h):
        """The light of a wall at a place along it and a height, from whichever side it is seen, and the material there."""
        a, way = np.array(line[0], float), normalised(np.subtract(line[1], line[0]))
        for inward in (np.array([-way[1], way[0]]), np.array([way[1], -way[0]])):
            start = (*(a + s * way - 0.5 * inward), h)
            if self.met(start, (*inward, 0), 1.0)[1]:
                return self.light(start, (*inward, 0))
        return np.full(3, -9.0), None

    def glass_lights(self):
        """Gate 17: the middle of every bay has the light of its page, bars are dark, and the front glass shows its letters."""
        wrong, tally, bars, most = [], defaultdict(int), [], 0.0
        for band in BANDS:
            for start, end in glazing(band, BANDS):
                bays = bays_of(band, start, end)
                runs = RUNS.get((band.line, band.row, start)) or [(0, ROW_PAGES.get(band.row, USUAL))]
                for k in range(bays):
                    page = next(page for at, page in reversed(runs) if at <= k)
                    wanted = PAGES[page].get(band.strip, np.zeros(3)) * pane_fall(sum(band.take) / 2)
                    read = self._wall_light(band.line, start + (k + 0.5) * (end - start) / bays, sum(band.row) / 2)[0]
                    tally[page], most = tally[page] + 1, max(most, float(read.max()))
                    wrong += [(np.round(band.line[0], 1).tolist(), k)] if np.abs(read - wanted).max() > 0.12 * wanted.max() else []
                    if k and band.strip in ("head", "pier", "block"):
                        at_bar = self._wall_light(band.line, start + k * (end - start) / bays, sum(band.row) / 2)[0]
                        bars.append(float(at_bar.max() / max(wanted.max(), 0.01)))
        self.report.note("17 bays by their light: usual, warm, other, none", [tally[page] for page in range(len(PAGES))])
        self.report.near(f"17 bays, of {sum(tally.values())}, whose light is not their page's {wrong[:4]}", len(wrong), 0, 0)
        self.report.at_most("17 the brightest bay at its middle", most, 0.46)
        self.report.at_most(f"17 bars, {len(bars)}: the brightest, in parts of its pane", max(bars), 0.35)
        front = np.array([self.light((u, 240, SIGN_ROW[1] - 0.45), (0, -1, 0))[0][0] for u in np.arange(9.4, -9.0, -0.05)])
        self.report.near("17 letters behind the front glass, red, the brightest", float(front.max()), LETTER_LIGHT[0], 0.01)
        self.report.near("17 the glass before them, red, the middle one", float(np.median(front)), FOLD_LIGHT[0], 0.02)
        self.report.near("17 glass in the step of the folded roof, red", float(self.light((30, 215, 16.0), (-1, 0, 0))[0][0]), FOLD_LIGHT[0], 0.02)

    def walkway(self):
        """Gate 13."""
        glazed_ = [band for band in BANDS if band.strip == "walkway" and band.row == WALK_ROW]
        spots = [(band.line, sum(glazing(band, BANDS)[0]) / 2) for band in glazed_]
        self._wrong("13 walkway at h 7.5", [(*spot, 7.5) for spot in spots], "dark_glass")
        self._wrong("13 walkway at h 5.5 and 9.5", [(*spot, h) for spot in spots for h in (5.5, 9.5)], "panel_grey")
        strip = (STRIP[2], STRIP[1])
        self._wrong("13 strip by the tower", [(strip, s, h) for s in (8, 15, 33) for h in (7.7, 12.7)], "dark_glass")
        self._wrong("13 strip by the tower, between its storeys", [(strip, s, 9.9) for s in (8, 15, 33)], "panel_grey")
        spot, way = (np.array(p) for p in WALK_ACROSS)
        met = self.met((*(spot + 9 * way), 2.5), (*-way, 0), 18)[1]
        self.report.near(f"13 a level ray under the walkway meets something but a column: {met}", int(met not in (None, "panel_grey")), 0, 0)

    def undercrofts(self):
        """Gate 14: dark back walls, a floor everywhere under the pier's walls, every leg in its place, and none with a head of its own."""
        for name, line, s in OPEN_SEEN:
            a, way = np.array(line[0], float), normalised(np.subtract(line[1], line[0]))
            inward = np.array([-way[1], way[0]])
            point, met, _ = self.met((*(a + s * way - inward), 2.5), (*inward, 0))
            self.report.near(f"14 back wall behind {name}", float((point[:2] - a) @ inward) if met == "dark_gap" else -99, FEET[0].deep, 0.05)
        corners = [np.array(p[:2]) for p in PIER[2:]]
        bare = []
        for a, b in pairwise(corners):
            for part in (np.arange(max(1, int(math.dist(a, b) / 2))) + 0.5) / max(1, int(math.dist(a, b) / 2)):
                spot = a + part * (b - a) - 0.6 * outward(a, b)[:2]
                point, met, _ = self.met((*spot, 2.5), DOWN)
                bare += [] if met == "dark_gap" and point[2] <= floor_level(*spot, FLOOR_H[1]) + 0.05 else [spot.round(1).tolist()]
        self.report.near(f"14 places under the pier's walls without a floor {bare[:5]}", len(bare), 0, 0)
        legs = [np.mean(ring, axis=0) for ring in pier_columns(without_stubs(corners))]
        missed = [spot.round(1).tolist() for spot in legs if self.met((*(spot + (0, 1.2)), 2.0), (0, -1, 0), 1.2)[1] != "panel_grey"]
        self.report.near(f"14 columns missed of {len(legs)} {missed[:4]}", len(missed), 0, 0)
        middles, panel = self.corners.mean(1), self.model.material == self.model.material_named("panel_grey")
        heads = panel & (self.normals[:, 2] > 0.5) & (middles[:, 2] > 3.0) & (middles[:, 2] < 4.9) & within(middles[:, :2], corners)
        self.report.near("14 heads of columns and struts over h 3.0", int(heads.sum()), 0, 0)
        self.report.near("14 braces", sum(len(braces) for *_, braces in FRONT_LEGS), 8, 0)

    def kerb(self):
        """Gate 15: ledge, canopy, slab, and the bays and rows of the panes, counted by the bars that the picture draws on them."""
        for name, spot, h, material in (("ledge", (0, -0.93), LEDGE_TOP[0], "roof_white"), ("slab", (0, -7.5), SLAB_TOP, "roof_white"),
                                        *((f"canopy at u {u}", (u, -6.2), CANOPY_TOP[0], "canopy_glass") for u in CANOPY_AT)):  # fmt: skip
            point, met, _ = self.met((*spot, 30), DOWN)
            self.report.near(f"15 {name}", point[2] if met == material else -99, h, 0.05)
        self.report.near("15 canopy at u 0: none", int(self.met((CANOPY_GONE, -6.2, 30), DOWN)[1] == "canopy_glass"), 0, 0)
        level = [(u, KERB_V - 0.5, 13.7) for u in np.arange(0.03 - RECESS_U, RECESS_U - 0.02, 0.02)]
        upright = [(1.7, KERB_V - 0.5, h) for h in np.arange(KERB_ROWS[0] + 0.08, KERB_ROWS[-1] - 0.05, 0.01)]
        for name, spots, wanted in (("bays", level, KERB_BAYS), ("rows", upright, len(KERB_ROWS) - 1)):
            light = np.array([self.base_at(spot, (0, 1, 0))[1].mean() for spot in spots])
            near_ = np.array([np.median(light[max(0, i - 40) : i + 40]) for i in range(len(light))])
            bar = light < BARE * near_
            self.report.near(f"15 {name} of panes", int((bar[1:-1] & ~bar[:-2])[60:-60 if name == "bays" else None].sum()) + 1, wanted, 0)

    def terraces(self):
        """Gate 16: the uprights, counted along both open sides of each terrace at half their height."""
        for name, (u, v) in zip(("south", "north"), TERRACES):
            side, outer = (1, u[1]) if u[0] > 0 else (-1, u[0])
            along_side = [self.met((outer + side, y, 16.5), (-side, 0, 0), 1.05)[1] for y in np.arange(v[0], v[1] - 0.5, 0.03)]
            along_front = [self.met((x, v[1] + 1, 16.5), (0, -1, 0), 1.05)[1] for x in np.arange(outer, side * SLANT_AT_FRONT, -side * 0.03)]
            count = sum(b == "roof_white" and a != b for met in (along_side, along_front) for a, b in pairwise([None, *met]))
            self.report.at_least(f"16 uprights on the {name} terrace", count, 16)


def measure_manifest(report, path, out):
    """Installs the model into a copy of the airport's folder, then every other entry again, and compares the folders."""
    here, draft = REPO / "scenery" / AIRPORT, out / "draft" / AIRPORT
    shutil.copytree(here, draft, dirs_exist_ok=True)
    manifest.install(draft, AIRPORT, path, ENTRY, removes=REMOVES)
    text = (draft / "manifest.json").read_text(encoding="utf-8")
    before, after = json.loads((here / "manifest.json").read_text(encoding="utf-8")), json.loads(text)
    others = [m for m in before["models"] if m["id"] != ENTRY["id"]]
    report.near("20 entries of other models lost or changed", sum(m not in after["models"] for m in others), 0, 0)
    report.near("20 entries of this model", sum(m == ENTRY for m in after["models"]), 1, 0)
    files = [p for p in here.iterdir() if p.name not in ("manifest.json", MODEL)]
    changed = [p.name for p in files if p.read_bytes() != (draft / p.name).read_bytes()]
    report.near(f"20 other files whose bytes changed {changed}", len(changed), 0, 0)
    kept = after["version"] == before["version"] == "1.1.1" and all(after[key] == before[key] for key in ("removes", "cameraPosition"))
    report.near(f"20 version {after['version']}, removes and the camera's place kept", int(kept), 1, 0)
    ids = [name for model in after["models"] for name in model["replaces"]] + after["removes"]
    report.near("20 buildings of the map that stand in two places", len(ids) - len(set(ids)), 0, 0)
    for entry in others:
        manifest.install(draft, AIRPORT, draft / entry["modelFile"], entry)
    report.near("20 the manifest is the same whoever installs last", int((draft / "manifest.json").read_text(encoding="utf-8") == text), 1, 0)


LEVELS_LEFT = (  # material and heights in the model
    ("roof_grey", 12.30, 12.36), ("roof_grey", 14.50, 14.70),  # inner edges of the wing's, side roof's and high piece's rims, in their corners
    ("roof_white", 10.05, 10.25),  # the sharp tip of the north link's roof at the pier's wall
    ("roof_white", 19.36, 19.45),  # the block's roof at its short returns, whose glass reaches up beside it
    ("roof_white", 15.05, 15.12),  # the back end of the folded roof's underside, at the slanting wall behind it
    ("metal_dark", 19.46, 19.54),  # the heads of the glass in the block's short returns
    ("roof_white", 9.00, 9.09),  # the head of the square bay's glass, whose frame is only 0.35 m wide
    ("dark_gap", -0.10, 1.20),  # the floors of the open storeys: they show between the columns
    ("roof_white", 9.60, 9.65),  # the north corridor's end, inside Terminal 3's office block
)  # fmt: skip


def measure_terminal(path, out):
    gates = Gates(path)
    report = gates.report
    allowed = "KHR_materials_specular", "KHR_texture_transform"
    measure.standard(report, gates.model, 50_000, side=1024, images=5, materials=11, allowed=allowed)
    shape = gates.paint, gates.extent, gates.heights, gates.folded_edges, gates.round_drums, gates.joints
    storeys = gates.kerb, gates.storeys, gates.flush, gates.walkway, gates.undercrofts, gates.terraces
    for check in (*shape, gates.finished, *storeys, gates.lights, gates.glass_lights, gates.dashes):
        check()
    measure_manifest(report, path, out.parent)
    measure.hidden_levels(report, gates.model, LEVELS_LEFT)
    report.write(out)
    return report


# ================================================================ stills (brief, "Stills")
def bearing(b):
    return views.turn_of(b, AXIS)


AFTERNOON, MORNING = (bearing(212), 46), (bearing(120), 35)
LENS = {"exposure": -0.7}
FILM, AERIAL, DEPARTURE = (1920, 1080), (3648, 2432), (4304, 2870)


def solved(camera, size, crop=None, times=1, **light):
    """A still from a solved photo, drawn so many times as large. camera is its eye, its yaw, pitch and roll, and its focal length; crop is
    in pixels of the photo."""
    eye, turn, focal = camera
    size, crop = tuple(times * s for s in size), crop and tuple(times * c for c in crop)
    return {**views.photo(place(*eye), *turn, focal * times, size, crop), "light": AFTERNOON, **LENS, **light}


def near(eye, target, view=60, light=AFTERNOON, size=(1600, 900)):
    return {"eye": place(*eye), "target": place(*target), "view": view, "size": size, "light": light, **LENS}


def cab(b, down, view):
    return {"eye": place(112.84, -27.33, 63.45), "yaw": bearing(b), "pitch": down, "view": view, "size": (1920, 1080), "light": AFTERNOON, **LENS}


def plan(u, v):
    return {"eye": place(u, v, 400), "yaw": 90, "pitch": -90, "flat": 150, "size": (1500, 1500), "light": (bearing(150), 60), **LENS}


VIEWS = {
    "01_cab_50": cab(50, -10, 60), "01_cab_42": cab(42, -9, 15), "01_cab_50_close": cab(50, -9, 15), "01_cab_62": cab(62, -9, 15),
    "02_south": solved(((172.90, 319.52, 3.32), (-121.16, 2.95, 0.56), 1693), FILM),
    "03_head": solved(((44.21, 385.06, 5.37), (-87.36, 1.12, -0.34), 1540), FILM),
    "04_head_north": solved(((-68.00, 385.74, 4.95), (-77.94, -0.75, -1.60), 1634), FILM),
    "05_north": solved(((-481.00, 329.10, 73.44), (-39.21, -6.63, -2.00), 3756), DEPARTURE, (0, 1330, 2500, 1830), overcast=True, exposure=0),
    "06_runway": solved(((635.33, 713.43, 6.52), (-132.57, 5.43, -0.77), 1767), FILM),
    "08_east": solved(((-3753.16, 7235.60, 2811.98), (-62.09, -20.39, 0.70), 14868), AERIAL, (1550, 780, 2050, 1030), 3),
    "09_plan_hall": plan(0, 20), "09_plan_pier": plan(0, 150), "09_plan_walkway": plan(90, 10),
    "11_terminal_1": near((165, 5, 22), (142, -34, 9)), "11_tower": near((128, 22, 24), (104, -4, 11)),
    "11_north": near((-128, 42, 18), (-85, 18, 8)), "11_walkway": near((190, 150, 30), (50, 70, 12)),
    "12_terrace": near((-105, 95, 28), (-50, 50, 15)),
    "13_legs": near((46, 292, 3.5), (44, 262, 4), 50), "13_corner": near((-100, 85, 6), (-66, 52, 6)),
    "13_walk": near((150, 45, 7), (98, 14, 7)), "13_bay": near((118, 62, 8), (90, 34, 7), 40), "13_fold": near((52, 262, 17), (14, 216, 15), 40),
    "14_air": near((-150, 330, 90), (0, 150, 10)), "15_fold": near((60, 275, 24), (5, 215, 14), light=MORNING),
    "15_back": near((-70, 175, 30), (0, 210, 13), light=MORNING), "15_kerb": near((95, -62, 40), (20, 20, 12)),
    "10_kerb": near((35, -52, 12), (12, 0, 12)), "10_wing": near((95, -62, 14), (62, -14, 10)), "10_name": near((30, -30, 8), (34, 0, 12), 45),
    "10_shops": near((-20, -40, 7), (-14, 0, 6), 50),
}  # fmt: skip


def load_neighbours():
    """The tower and Terminal 1 at their places beside this model."""
    for file, there in (("tower.glb", TOWER), ("terminal-1.glb", TERMINAL_1)):
        before = set(bpy.data.objects)
        views.load(REPO / "scenery" / AIRPORT / file)
        move = Matrix.Translation(place(*there.zero, there.height)) @ Matrix.Rotation(math.atan2(there.turn[0][1], there.turn[0][0]), 4, "Z")
        for item in set(bpy.data.objects) - before:
            if item.parent is None:
                item.matrix_world = move @ item.matrix_world


def render(path, out, wanted, samples):
    views.clear_scene()
    views.load(path)
    load_neighbours()
    views.ground()
    views.settings(samples)
    for name, view in VIEWS.items():
        if "all" in wanted or any(name.startswith(w) for w in wanted):
            views.still(out / f"{name}.png", view, AFTERNOON)


def built(broken, path):
    """Builds the model into a file. The break "origin" gives it the zero on the kerb, which the manifest knows nothing of; "glow" leaves out where in
    its picture each material's light lies."""
    right = ORIGIN[:2].copy()
    if "origin" in broken:
        ORIGIN[:2] = 0.0
    views.clear_scene()
    glb.export([build(broken)], path)
    glb.slim(path, tuple(name for name in MATERIALS if name not in PICTURED))
    dull_bars(path)
    if "glow" not in broken:
        place_light(path)
    ORIGIN[:2] = right


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--install", type=Path, nargs="?", const=REPO / "scenery" / AIRPORT, help="the airport folder the GLB and its entry go into")
    parser.add_argument("--views", default="")
    parser.add_argument("--samples", type=int, default=48)
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLB already in --out")
    parser.add_argument("--draft", action="store_true", help="end well though a measure fails, so that a builder sends the files back")
    parser.add_argument("--break", dest="broken", default="", help="build it wrong on purpose, to see gates fail: names from BREAKS, with commas")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    wanted.broken = set(filter(None, wanted.broken.split(",")))
    if not wanted.broken <= set(BREAKS):
        parser.error(f"--break knows {', '.join(BREAKS)}")
    out = wanted.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    path = out / MODEL
    if not wanted.no_build:
        built(wanted.broken, path)
    report = measure_terminal(path, out / "terminal_2_measures.json")
    if wanted.views:
        render(path, out, wanted.views.split(","), wanted.samples)
    if wanted.install:
        if report.failed or wanted.broken:
            raise SystemExit("not installed: a measure failed, or it was built wrong on purpose")
        manifest.install(wanted.install, AIRPORT, path, ENTRY, removes=REMOVES)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
