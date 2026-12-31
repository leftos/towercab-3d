"""KAPC Skyservice: a dark hangar with ten stepped door leaves, and its terminal of a pale block and a dark wing under one slanting roof.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    blender --background --factory-startup --python-exit-code 1 --python scripts/scenery/kapc/skyservice_hangar.py -- --out .tmp/scenery/kapc

    --out DIR      where the GLB, skyservice_hangar_measures.json and any stills go
    --install      also copy the GLB into the mod folder and put its entry in manifest.json
    --views a,b    also render these stills, or "all"
    --draft        do not fail the run when a measure fails
    --no-build     measure and render the GLB already in --out
    --break NAME   build it wrong on purpose, to see a gate fail: "leaves" makes nine door leaves, "roof" lays the wing's roof level,
                   "deck" puts both parts of the deck in one line, "light" doubles the light of the lamps on the wall

How it is put together: every shape is a set of flat sheets, each an outline of any form, that need not share their corners. "Shape.closed"
then puts every corner into each edge it lies on and cuts the sheets into triangles, so that no edge is left open. Walls are laid out by
"tile": a stretch of wall with its windows, doors and lines as flush cells. The GLB is read back from disk and measured.

Four pictures are drawn here, none from a photograph: the relief of the ribs, that of the boards, the windows by day, and all light at night.
Windows are "TILES" in the last two. Their borders and bars are cells too: a bar painted on glass takes its reflection. Ribbed walls read the
light by a second set of texture coordinates, since the ribs take the first.

Axes, as in the brief: +X is u, bearing 62.8, from the ramp to the road; +Y is v, bearing 332.8, toward the terminal; Z is h over the ramp
before the doors. The origin is the middle of the hangar. Metres.

Sources in the comments: "brief" is docs/modelling/briefs/kapc-hangars.md, whose tables hold every size below that has no other source.
P published, L lidar, M measured on solved photos, F read off photos, S settled in the brief without a source, "chosen" a choice made here.
"""

import argparse
import json
import math
import shutil
import struct
import sys
from collections import Counter
from dataclasses import dataclass
from itertools import pairwise
from pathlib import Path

import numpy as np

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, measure, textures, views
from common.mesh import GROUND_ROWS, Solid, chain, ground_shade, normalised, to_object
from mathutils.bvhtree import BVHTree

# ---------------------------------------------------------------- where it stands (brief)
AXIS = 62.8  # bearing of +X
LATITUDE, LONGITUDE = 38.2182968, -122.2734053
VERSION = "1.1.1"
SKIRT = -5.0
SUNK = 0.03  # how far a part goes on into the one it meets

# ---------------------------------------------------------------- hangar
HALF = 30.48  # P: 40,000 sq ft and square; M
RIDGE, SLOPE = 12.10, 0.0417  # M
TRIM_HIGH, TRIM_OUT, TRIM_LEAN = 0.35, 0.06, 0.012  # M; how much higher the step under it lies at the wall is chosen: 11 degrees, no level face
CAP_HALF, CAP_HIGH, CAP_OUT = 0.3, 0.12, 0.03  # F; how far it ends before the trim is chosen
DOOR_V, HEAD = (-24.55, 21.35), 8.53  # M; P
JOINTS = (16.75, 12.16, 7.56, 2.96, -1.63, -6.23, -10.83, -15.42, -20.02)  # M
LEAF_DEPTHS = (0.89, 1.28, 1.68, 2.07, 2.46)  # M: behind the front, from each jamb to the middle
LEAF_WINDOWS = ((17.65, 20.80), (12.95, 16.10), (8.35, 11.45), (3.75, 6.80), (-0.10, 2.70))  # M: the northern five, mirrored about MIDDLE
MIDDLE = -1.63
LEAF_WINDOW_H, LEAF_FRAME = (1.60, 2.35), 0.10  # M; the frame lies inside these sizes, as the photos show
SEAM, SEAM_TONE, STEP_TONE = 0.12, 0.55, 0.45  # brief
# F, the drafter's photo from the air: beside every step a dark line on the deeper leaf, 0.30 of its tone at the joint and 0.76 at 0.3 m.
JOINT_LINE, JOINT_LINE_TONE = 0.20, 0.50
FRAME_TONE = 0.50  # M: 0.48 and 0.54 of the leaf in the same photo
HEAD_BAND = 0.45  # M: a nearly black band lies on every leaf and step under the head, in the drafter's photo and in the dusk film
HEAD_TONE, HEAD_REACH = 0.60, 1.6  # M: that photo has 0.35 of the leaf's tone 0.7 m under the head and 0.98 at 2.5 m; the look guide allows 0.60
FLOOR_OUT, FLOOR_H = -30.60, (0.25, 0.30)  # S: its front edge, and its height there and at the deepest leaf
FLOOR_TONES = (0.38, 0.55)  # its top and its front, of the roof's white: nowhere darker than the leaves, or it draws a line under the whole door
NORTH_WINDOW, NORTH_WINDOW_H, NORTH_DOOR, DOOR_HIGH = (28.0, 29.9), (0.95, 2.70), (26.85, 28.0), 2.1  # M
NORTH_DOOR_TONE = 0.78  # M: of the wall beside it in the company photo
ROAD_WINDOWS, ROAD_WINDOW, ROAD_WINDOW_H = (4.6, 1.25, -2.05, -5.35), 1.55, (5.2, 7.2)  # M
LOUVRES, LOUVRE, LOUVRE_H, ROAD_DOOR = (9.9, -9.1), (1.4, 0.9), 5.7, (-29.2, -28.2)  # M

# ---------------------------------------------------------------- lamps
DOOR_LAMPS, DOOR_LAMP_H = (24.4, 19.2, 8.7, -1.4, -11.8, -21.8, -27.4), 8.96  # M
SOUTH_LAMPS, SOUTH_LAMP_H = (-24.6, -13.6, -6.1), 9.1  # M
# M: photo of October 2025 at pixels 1600, 1466 and 2116, 1472 and 2437, 1489, company photo at 184, 713 and 250, 704 and 380, 699. The first
# stands on the deck's north part, and the two photos agree within 0.4 m.
DECK_LAMPS, DECK_LAMP_H = (47.7, 40.05, 32.65), 4.05
ARM, ARM_LONG, LAMP_HEAD = 0.12, 1.0, (0.30, 0.5)  # M length, F shape: thick, long, and the flat head's width and length
ARM_LENS = (0.20, 0.38)  # chosen
# M, film: the lamps over the door are its brightest points, 0.75 m wide. Their lens hangs under the head and shows its sides to the cab, larger
# than life: how deep it hangs, as wide and long as the head. Any smaller, it falls between the samples of a pixel from the cab at 60 degrees.
HANG_DEEP = 0.50
BOX_LAMPS, BOX_LAMP_H, BOX_LAMP = (48.95, 43.9, 38.95, 33.9), 7.75, (0.25, 0.15, 0.35)  # M: wide, deep, high
SMALL_LAMP = (-HALF, 27.7, 4.5)  # M: over the door north of the big one, and never seen lit
BOX_LENS = (0.17, 0.09)  # chosen

# ---------------------------------------------------------------- the terminal's block
BLOCK_U, BLOCK_V, BLOCK_TOP = (-36.55, -4.3), (30.45, 41.8), 11.33  # M
BLOCK_STEP = (-8.0, 37.5)  # M, helicopter film, 0.6 m: from this v on the road end stands back to this u
BLOCK_ROAD_WINDOW, BLOCK_ROAD_WINDOW_H = (32.5, 33.7), ((4.4, 6.3), (0.6, 2.4))  # M, the same film, 0.6 m
HIDDEN_TOP = 10.80  # so high the block's south wall goes on inside the hangar in the hangar's own paint
COPING, COPING_TONE = 0.12, 0.76  # M; M: 0.30 of the block's wall in the company photo
# The rim is 0.30 m wide (brief, S). Behind it comes a steep drop, then a slope of 17 degrees down to the deck, which begins 1.5 m behind the
# outer face and falls away from the cab: so asked for by the orchestrator, in place of the brief's one leaning face of 0.35 m.
RIM, DROP, DECK_IN, DECK_H, DECK_FALL = 0.30, (0.40, 11.10), 1.5, 10.75, 0.10
GROUND_U = -35.5  # M: the ground floor's wall on the ramp side
NOTCH = (3.79, 3.99)  # its ceiling at the ramp and at that wall: it goes on from the deck's soffit and rises by 11 degrees (chosen)
BLOCK_JOINTS, BLOCK_JOINT, JOINT_TONE = (38.1, 34.5), 0.06, 0.88  # M; width chosen; the look guide's tone, 0.84 in the company photo
BLOCK_WINDOW = ((32.4, 40.4), (4.42, 6.97))  # M, as all windows of the terminal but those on the road side
SOUTH_WINDOW, SOUTH_WINDOW_H = (-34.62, -32.80), ((5.40, 7.27), (1.15, 2.95))
GROUND_WINDOWS, GROUND_WINDOW_H = ((31.75, 33.45), (35.55, 36.8)), (0.98, 2.90)
BOX_U, BOX_V, BOX_GLASS, BOX_TOP = (-39.2, GROUND_U + SUNK), (38.3, 41.7), 2.85, 4.05  # M; the top ends inside the deck and the block
BOX_PIT = 3.55  # its top falls to one point there: level, it drew a line through the deck's edge from 300 m
BOX_DOOR = -36.75  # M: how far back the doors on its sides reach, in both close photos; the rest is boarded
AERIAL, AERIAL_THICK, AERIAL_TOP = (-31.6, 34.5), 0.08, 13.1  # M

# ---------------------------------------------------------------- the terminal's wing
WING_U, WING_V = -36.55, 52.45  # M: ramp wall and outer wall
WING_ROAD = ((-8.5, BLOCK_V[1] - SUNK), (-12.6, WING_V))  # M, 2 m: the road wall, from the block to the outer corner
ROOF_V, ROOF_H, ROOF_U, ROOF_THICK = (40.7, 53.3), (9.62, 8.00), -37.4, 0.50  # M
ROOF_ROAD = (-8.05, -12.4)  # M, 2 m: u of the roof's road edge at the block and at the outer eave
ROOF_OVER, SOFFIT_RISE = 0.85, 0.05  # M; brief
FASCIA_TONE = 0.70  # M: 0.46 to 0.72 of the wing's wall in the company photo, 0.57 to 0.82 in that of October 2025
WING_WINDOW = ((41.9, 48.3), (4.42, 7.25))
SQUARE_WINDOW = ((49.85, 51.4), (5.45, 7.25))
WING_GLASS = ((42.7, 48.6), 2.85)
OUTER_WINDOWS = ((-18.6, -16.65), (-23.85, -21.9), (-27.8, -25.85), (-31.35, -29.4), (-35.55, -33.6))
OUTER_WINDOW_H, PIPES, PIPE = (5.3, 7.5), (-18.9, -28.2), 0.12
WING_ROAD_WINDOWS, WING_ROAD_WINDOW, WING_ROAD_WINDOW_H, WING_ROAD_DOOR = 4, 1.5, (5.3, 7.0), (2.0, 2.4)  # S

# ---------------------------------------------------------------- deck, rail, stair, road canopy
SOUTH_DECK = ((-41.8, WING_U + SUNK), (30.7, 41.8), (3.72, 4.42))  # M
NORTH_DECK = ((-39.4, WING_U + SUNK), (41.8 - SUNK, 54.0), (3.68, 4.38))  # M
LANDING_END = -36.25  # M: u where the deck ends beyond the wing's outer wall, at the stair's head
POST, CANOPY_POST = 0.15, 0.25  # M; S
FOOT, FOOT_LEAN = (0.32, 0.45), 0.03  # M: wide, high; its top falls outward by 10 degrees, so that it is no level face behind the post (chosen)
FOOTED_POSTS = ((-41.65, 31.05), (-41.65, 36.45), (-41.65, 41.75), (-39.3, 47.9))  # M
PLAIN_POSTS = ((-39.3, 53.85), (-36.7, 53.85), (-36.75, 52.6))  # M
RAIL_PATH = ((-36.62, 30.78), (-41.72, 30.78), (-41.72, 41.72), (-39.32, 41.72), (-39.32, 53.92), (-36.32, 53.92))  # on the deck's edges
RAIL_TOP, RAIL_POST, RAIL_EVERY, RAIL_BAR, RAIL_LOW_BAR = 5.56, 0.06, 1.5, 0.06, 0.05  # M; brief
LOW_BAR_IN = 0.025  # chosen: the lower bar runs so far inside the posts' middle, or its sides would lie almost in the plane of theirs
STAIR_U, STAIR_V, STAIR_TOP = (-36.3, -29.2), (52.55, 53.97), 4.34  # M upper end, width and slope; its foot is hidden behind a fence
STRINGER, STAIR_SLAB = (0.10, 0.34), 0.08  # chosen: thick and deep; thick
STAIR_RAIL, STAIR_POSTS, STAIR_POST_U = 0.95, 10, (-35.82, -29.35)  # M: height over the slope, number on a side, the first and the last
CANOPY_H = (3.9, 5.0)  # M, 2 m
CANOPY_FRONT = ((-4.3, 39.5), (0.3, 41.0), (1.2, 47.2), (-1.5, 53.4))  # M, 2 m
CANOPY_BACK, CANOPY_PARTS = -11.5, 28
CANOPY_POSTS = ((-0.6, 41.6), (0.2, 47.2), (-2.4, 52.8))  # S

# ---------------------------------------------------------------- materials (brief): name, colour, roughness, reflection
PAINTS = {
    "ribbed": ("bronze_ribbed", "#7D7772", 0.70, 1),
    "bronze": ("bronze_plain", "#7D7772", 0.75, 1),
    "wing": ("wing_boards", "#7A7673", 0.75, 1),
    "block": ("block_boards", "#C4BDB2", 0.80, 1),
    "white": ("roof_white", "#D3D4D2", 0.90, 1),
    "grey": ("roof_grey", "#C9CDCF", 0.90, 1),
    "hall": ("glass_terminal", "#FFFFFF", 0.12, 3.5),
    "glass": ("glass_dark", "#FFFFFF", 0.15, 3.5),
    "dark": ("dark_gap", "#3A3C3E", 0.90, 1),
    "lamp": ("lamp_lens", "#3A3C3E", 0.40, 1),  # dark by day, as in the photos
}
GLASS_FACTOR = 0.3  # both glasses' specularFactor: at 1 a pane seen along the wall turns paler than any photo. The tint makes up head-on
GLASS = ("hall", "glass", "lamp")  # no darkening at the ground (brief), nor under a roof
NO_PICTURE = ("bronze", "white", "grey", "dark")
EAVE_TONE, EAVE_REACH = 0.80, 1.5  # brief: walls under a roof or the deck, and how far down the shade reaches

# ---------------------------------------------------------------- pictures. Lengths in metres
PIXELS = 512
RIB_TILE, RIBS, RIB_WIDE, RIB_SOFT, RIB_DEEP = 4.88, 16, 0.045, 0.03, 0.006  # brief: 0.305 apart; the rest F and chosen, for slopes near 0.25
BOARDS, BOARD_TILE = 16, 2.40  # brief: boards 0.15 m high on the block; the wing has the same tile at twice the size
GROOVE, GROOVE_DEEP, BOARD_LEAN = 0.010, 0.003, 0.03  # chosen; no two boards lean alike, which gives the faint level streaks of the photos
TILED = {"ribbed": RIB_TILE, "block": BOARD_TILE, "wing": 2 * BOARD_TILE}
SILL, TOP_OF_PANE = "#232B30", "#2A3338"  # look guide; the sill as measured in the app at Atlantic
# M: bars beside the wall they stand in, linear. Block: 0.15 to 0.21 of its boards. Wing: 0.17 to 0.21 in the company photo, 0.21 to 0.31 in that
# of October 2025. Reveals: 0.01 to 0.13.
FRAME, BLOCK_FRAME, REVEAL = "#3C3B3D", "#4C4A4B", "#17191B"

# ---------------------------------------------------------------- light at night, linear (brief, "Night"; look guide, section 7)
WARM, NEUTRAL = np.array((1.0, 0.70, 0.40)), np.array((1.0, 0.84, 0.64))
ORANGE = np.array((1.0, 0.55, 0.32))  # M: the film's glow upstairs, less the camera's own share
UPSTAIRS, SIDE, GROUND = 0.50 * ORANGE, 0.25 * ORANGE, 0.16 * NEUTRAL
# The app's curve takes the lowest channel off a weak light and turns it to mustard: weak ones are nearly neutral.
LEAF_LIGHT = 0.20 * np.array((1.0, 0.90, 0.76))
# Brief; how far over a lamp it reaches is chosen. The leaves, 0.9 to 2.5 m behind the front, take none: seen aslant, their share of it stood
# beside each lamp as a spot of its own.
WASH, WASH_REACH, WASH_OVER, WASH_COLOUR = 0.20, 2.5, 1.5, np.array((1.0, 0.93, 0.82))
WASH_POWER = 3  # chosen on the stills: half of the light is left 0.75 m from the lamp
AT_SILL = 0.65  # brief: a pane's light at its sill, of that at its head


@dataclass(frozen=True)
class Tile:
    """A window in the pictures: its box in pixels from the lower left, its size, its bars (middle and width) and its light.

    Places along it count from its southern end, or from the ramp. reveal is how much of both ends and of the head the wall's
    thickness hides, edge how wide the frame is inside it.
    """

    box: tuple
    size: tuple
    uprights: tuple = ()
    levels: tuple = ()
    light: object = 0.0
    reveal: tuple = (0.2, 0.2, 0.1)
    frame: str = FRAME
    edge: float = 0.08


NO_REVEAL = (0.0, 0.0, 0.0)
TWO_ROWS = ((1.45, 0.07),)  # of a window on the wing's outer side
# M: every bar is the middle between its places in the company photo and in that of October 2025, which look at the glass from the south and from
# the north. The wing's windows have seven and six lights, not five, and the level bar upstairs stands at h 6.66.
TILES = {
    "wing": Tile(
        (0, 0, 410, 114), (6.4, 2.83), ((1.03, 0.16), (1.45, 0.10), (2.53, 0.10), (3.64, 0.10), (4.75, 0.16), (5.76, 0.14)), ((2.24, 0.07),),
        UPSTAIRS, (0.12, 0.2, 0.1),
    ),
    "square": Tile((413, 0, 99, 114), (1.55, 1.80), (), ((1.20, 0.07),), UPSTAIRS),
    "block": Tile((0, 118, 256, 114), (4.0, 2.55), tuple((k, 0.2) for k in (1.0, 2.0, 3.0, 4.0)), (), UPSTAIRS, (0.2, 0.0, 0.1), BLOCK_FRAME, 0.10),
    "box": Tile((259, 118, 253, 114), (3.4, 2.85), ((0.55, 0.08), (1.8, 0.10)), ((2.30, 0.07),), GROUND, NO_REVEAL, FRAME, 0.10),
    "ground": Tile(
        (0, 236, 378, 114), (5.9, 2.85), ((0.95, 0.16), (1.4, 0.08), (2.55, 0.08), (3.75, 0.08), (4.9, 0.08)), ((2.30, 0.07),),
        GROUND, (0.15, 0.15, 0.1),
    ),
    "door": Tile((381, 236, 131, 114), (2.45, 2.85), ((1.22, 0.18),), ((0.1, 0.2), (2.35, 0.22)), GROUND, NO_REVEAL, FRAME, 0.12),
    "side_lit": Tile((0, 354, 100, 88), (1.95, 2.2), (), TWO_ROWS, SIDE),
    "side_dark": Tile((103, 354, 100, 88), (1.95, 2.2), (), TWO_ROWS),
    "south_dark": Tile((309, 354, 100, 88), (1.82, 1.87), ((0.91, 0.10),), ((1.27, 0.07),)),
    "low": Tile((412, 354, 100, 88), (1.70, 1.92), (), ((1.34, 0.07),), GROUND),
    "leaf": Tile((66, 446, 130, 62), (2.95, 0.55), light=LEAF_LIGHT, reveal=NO_REVEAL, edge=0.02),
    "road": Tile((200, 446, 80, 62), (1.55, 2.0), reveal=NO_REVEAL),
    "north": Tile((284, 446, 90, 62), (1.9, 1.75), ((0.6, 0.09),), ((1.2, 0.07),)),
    "glass_door": Tile((378, 446, 84, 62), (2.0, 2.4), ((1.0, 0.12),), (), GROUND, NO_REVEAL, FRAME, 0.10),
}  # fmt: skip
OUTER_LIT = (3, 4)  # brief: two in five of the other windows; the two nearest the ramp together, never single panes here and there
ROAD_LIT = (1, 2)  # the two over the glass door
WASH_BOX, WASH_MARGIN = (0, 446, 62, 62), 5  # pixels; the black round the wash
SPOT, SPOT_LOW = 14, (446, 62)
SPOTS = {"black": (466, np.zeros(3)), "arm": (481, 0.80 * NEUTRAL), "box": (496, 0.50 * WARM)}  # even spots of light: left edge in pixels, colour


def spot(name):
    """The middle of an even spot of light in the picture."""
    return (SPOTS[name][0] + SPOT / 2) / PIXELS, (SPOT_LOW[0] + SPOT_LOW[1] / 2) / PIXELS


UP, DOWN = (0, 0, 1), (0, 0, -1)

# Level faces hidden within 0.6 m behind an outer face that stay: material, and between which heights.
LEVELS_LEFT = (
    ("roof_white", 11.4, 12.0),  # the hangar's roof under the ridge cap, which runs on outside in the same plane
    ("dark_gap", 3.70, 3.80),  # the deck's underside where the entrance box goes through it: it faces down, and runs on outside
    ("bronze_plain", 7.5, 9.2),  # the soffit round the wing's corner, which is open on both sides of it
)


def roof(v):
    """Height of the hangar's roof."""
    return RIDGE - SLOPE * abs(v)


# ================================================================ shapes out of flat sheets
def turned(points):
    """The direction a flat outline faces, by its area on each side (Newell)."""
    points = np.asarray(points, float)
    return np.cross(points - points[0], np.roll(points, -1, axis=0) - points[0]).sum(0)


class Shape(Solid):
    """A closed shape made of flat sheets, whose corners may lie anywhere on each other's edges."""

    def __init__(self, name):
        super().__init__(name)
        self.sheets = []

    def sheet(self, points, paint, facing=None, tone=1.0, **looks):
        """Adds a flat outline of any form, anticlockwise as seen from outside, or either way round where facing gives the outside.

        looks are functions of a point: bent gives the smooth outward direction, for a sheet that stands for a part of a curve; shade
        what a roof over it leaves of its light; picture its place in the pictures of glass and light, or None for no light.
        """
        points = [np.asarray(p, float) for p in points]
        if facing is not None and turned(points) @ np.asarray(facing, float) < 0:
            points = points[::-1]
        self.sheets.append(([self._point(p) for p in points], paint, tone, looks))

    def closed(self):
        """Puts every corner into the edges it lies on, and cuts the sheets into triangles."""
        places = np.array(self.points)
        for ring, paint, tone, looks in self.sheets:
            bent, shade, picture = (looks.get(name) for name in ("bent", "shade", "picture"))
            dim = lambda p, shade=shade: ground_shade(p[2]) * (shade(p) if shade else 1.0)
            ring = [k for i, k in enumerate(ring) if k != ring[i - 1]]
            if len(ring) < 3:
                continue
            whole = [k for a, b in pairwise([*ring, ring[0]]) for k in on_edge(places, a, b)]
            corners = places[whole]
            facing = normalised(turned(corners))
            for three in ears(flattened(corners, facing)):
                points = [corners[i] for i in three]
                shades = [tone * (1.0 if paint in GLASS else dim(p)) for p in points]
                places_in = [picture(p) or spot("black") for p in points] if picture else [spot("black")] * 3
                self.face(points, paint, places_in, [bent(p) if bent else facing for p in points], shades)
        return self


def on_edge(places, a, b):
    """The first corner of an edge and every corner that lies on it, in order, without the last."""
    start, way = places[a], places[b] - places[a]
    along = (places - start) @ way / (way @ way)
    off = np.linalg.norm(places - start - along[:, None] * way, axis=1)
    between = np.flatnonzero((off < 2e-4) & (along > 1e-6) & (along < 1 - 1e-6))
    return [a, *(int(k) for k in between[np.argsort(along[between])] if k not in (a, b))]


def flattened(points, facing):
    """The points of a flat outline as two numbers each, anticlockwise."""
    side = normalised(np.cross(facing, np.eye(3)[np.abs(facing).argmin()]))
    return np.column_stack([points @ side, points @ np.cross(facing, side)])


def cross(a, b):
    return a[..., 0] * b[..., 1] - a[..., 1] * b[..., 0]


def ears(ring):
    """Cuts a flat outline into triangles that use all its corners, those on a straight edge too. Each step takes the best formed one."""
    left, found = list(range(len(ring))), []
    while len(left) > 3:
        worth = [ear_worth(ring[left], k) for k in range(len(left))]
        k = int(np.argmax(worth))
        if worth[k] <= 0:
            raise ValueError(f"an outline cannot be cut into triangles: {ring.round(3).tolist()}")
        found.append((left[k - 1], left[k], left[(k + 1) % len(left)]))
        del left[k]
    return [*found, tuple(left)]


def ear_worth(ring, k):
    """How well formed the triangle at a corner of an outline is, or -1 where it may not be cut off."""
    a, b, c = ring[k - 1], ring[k], ring[(k + 1) % len(ring)]
    area = cross(b - a, c - b)
    others = np.delete(ring, [(k - 1) % len(ring), k, (k + 1) % len(ring)], axis=0)
    rest = np.vstack([others, a, c])
    spread = np.ptp(rest, axis=0).max()
    flat = np.linalg.svd(rest - rest.mean(0), compute_uv=False)[1] < 1e-5 * max(spread, 1)
    if area < 1e-7 or flat:
        return -1
    inside = np.min([cross(q - p, others - p) for p, q in ((a, b), (b, c), (c, a))], axis=0) > -1e-7
    return -1 if inside.any() else area / max(np.sum((p - q) ** 2) for p, q in ((a, b), (b, c), (c, a)))


def extruded(name, outline, shift, paint):
    """A closed shape between a flat outline and the same outline shifted."""
    shape, shift = Shape(name), np.asarray(shift, float)
    near = [np.asarray(p, float) for p in outline]
    if turned(near) @ shift > 0:
        near = near[::-1]
    shape.sheet(near, paint)
    shape.sheet([p + shift for p in near[::-1]], paint)
    for a, b in pairwise([*near, near[0]]):
        shape.sheet([b, a, a + shift, b + shift], paint)
    return shape.closed()


def slab(name, outline, low, high, paints, *, curve=()):
    """A closed slab over an outline, anticlockwise from above. low is a function of u and v; paints are those of side, top and underside.

    curve holds the numbers of the outline's points that lie on one smooth curve.
    """
    shape, ways = Shape(name), [normalised(np.subtract(b, a)) for a, b in pairwise([*outline, outline[0]])]
    outward = {}
    for i in curve:
        way = sum(ways[k] for k in (i - 1, i) if k in curve and k + 1 in curve)
        outward[tuple(np.round(outline[i], 4))] = normalised([way[1], -way[0], 0])
    bent = lambda p: outward[tuple(np.round(p[:2], 4))]
    foot = [np.array([*p, low(*p)]) for p in outline]
    top = [np.array([*p, high]) for p in outline]
    for i in range(len(outline)):
        j = (i + 1) % len(outline)
        shape.sheet([foot[i], foot[j], top[j], top[i]], paints[0], bent=bent if i in curve and j in curve else None)
    shape.sheet(top, paints[1], UP)
    shape.sheet(foot, paints[2], DOWN)
    return shape.closed()


def square_post(name, at, levels, paint, foot_paint=None):
    """An upright square post through levels, each half its width and a height.

    A half of 0 is a tip, so that no level face hides in what the post enters.
    """
    shape = Shape(name)
    corners = [np.array(c) for c in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    rings = [[np.array([*(np.array(at) + half * c), h]) for c in corners] for half, h in levels]
    footed = foot_paint is not None
    for low, high in pairwise(rings):
        footed = footed and np.linalg.norm(low[0] - low[2]) > POST * 1.5
        for i in range(4):
            j = (i + 1) % 4
            shape.sheet([low[i], low[j], high[j], high[i]], foot_paint if footed else paint)
    for (half, _), ring, way in ((levels[0], rings[0], DOWN), (levels[-1], rings[-1], UP)):
        if half:
            shape.sheet(ring, foot_paint if footed and way is DOWN else paint, way)
    return shape.closed()


# ================================================================ walls with flush cells
@dataclass(frozen=True)
class Cell:
    """A flush part of a wall: from where to where along it, its two heights, its paint (None leaves it open) and tone.

    tile names its window in the pictures, which flip turns round. window is the two ends and two heights of the whole window that a
    pane belongs to, or None where the cell is all of it. lamp is the place along the wall of the lamp over the door that
    lights it.
    """

    along: tuple
    high: tuple
    paint: str | None
    tone: float = 1.0
    tile: str | None = None
    flip: bool = False
    window: tuple | None = None
    lamp: float | None = None

    def picture(self, s, h):
        """The place of a point in the pictures of glass and of light, or None where it gives none. A door's glass ends at the ground."""
        if self.lamp is not None:
            return wash_place(s - self.lamp, h - DOOR_LAMP_H)
        if not self.tile:
            return None
        ends, heights = self.window or (self.along, self.high)
        (left, low, wide, high), foot = TILES[self.tile].box, max(heights[0], 0)
        across, up = (s - ends[0]) / (ends[1] - ends[0]), max(h - foot, 0) / (heights[1] - foot)
        return (left + (1 - across if self.flip else across) * wide) / PIXELS, (low + up * high) / PIXELS


@dataclass(frozen=True)
class Wall:
    """An upright wall: how a place along it lies in plan, the way it faces, and how far along it a point lies."""

    place: object
    out: tuple
    along: object


@dataclass(frozen=True)
class Shadow:
    """The darkening under a roof or a deck over a wall. line is that of its underside: a place, the height there, and its slope.

    above is the height at which the wall comes out again over it, or None.
    """

    line: tuple
    above: float | None = None
    tone: float = EAVE_TONE
    reach: float = EAVE_REACH

    @property
    def end(self):
        return self.line[0], self.line[1] - self.reach, self.line[2]

    @property
    def rows(self):
        return () if self.above is None else (self.line[1], self.above)

    def at(self, s, h):
        at, high, slope = self.line
        down = high + slope * (s - at) - h
        return 1.0 if down < -1e-4 else self.tone + (1 - self.tone) * min(down / self.reach, 1)


def facing_u(u, way):
    """A wall across u, with its places along v."""
    return Wall(lambda a: (u, a), (way, 0, 0), lambda p: p[1])


def facing_v(v, way):
    return Wall(lambda a: (a, v), (0, way, 0), lambda p: p[0])


def slanting(start, end):
    """A wall from one point to another, with its outside on the right. Places along it are metres from the start."""
    start, way = np.array(start), normalised(np.subtract(end, start))
    return Wall(lambda a: start + a * way, (way[1], -way[0], 0), lambda p: float((np.asarray(p[:2]) - start) @ way))


def pane(along, high, tile, paint="hall"):
    """A window in one piece, whose edge is painted in the pictures."""
    return Cell(along, high, paint, tile=tile)


def openings(bars, start, end):
    """The stretches between two places that bars, each its middle and its width, leave open."""
    found, at = [], start
    for middle, width in sorted(bars):
        if middle - width / 2 > at + 1e-6:
            found.append((at, min(middle - width / 2, end)))
        at = max(at, middle + width / 2)
    return found if at > end - 1e-6 else [*found, (at, end)]


def closings(parts, start, end):
    """What lies before, between and after the open stretches."""
    places = [start, *(place for part in parts for place in part), end]
    return list(zip(places[::2], places[1::2], strict=True))


def glazed(along, high, name, paint="hall", flip=False):
    """A window as flush cells: its border and bars in the dark paint, and between them the panes. One down to the ground has a sill there."""
    window, foot = TILES[name], max(high[0], 0)
    (long, tall), (south, north, head) = window.size, window.reveal
    wide, up = (along[1] - along[0]) / long, (high[1] - foot) / tall
    place = lambda x: along[1] - x * wide if flip else along[0] + x * wide
    columns = openings(window.uprights, south + window.edge, long - north - window.edge)
    columns = sorted(tuple(sorted((place(a), place(b)))) for a, b in columns)
    rows = [(foot + a * up, foot + b * up) for a, b in openings(window.levels, window.edge, tall - head - window.edge)]
    inner = (columns[0][0], columns[-1][1])
    uprights = closings(columns, *along)
    yield from (Cell(part, high, "dark") for part in (uprights[0], uprights[-1]))
    yield from (Cell(inner, part, "dark") for part in closings(rows, *high))
    for row in rows:
        yield from (Cell(part, row, "dark") for part in uprights[1:-1])
        yield from (Cell(part, row, paint, tile=name, flip=flip, window=(along, high)) for part in columns)


def framed(along, high, tile, frame):
    """A window whose frame lies inside its size."""
    (a, b), (low, top) = along, high
    yield pane((a + frame, b - frame), (low + frame, top - frame), tile, "glass")
    yield from (Cell((a, b), part, "bronze", FRAME_TONE) for part in ((low, low + frame), (top - frame, top)))
    yield from (Cell(part, (low + frame, top - frame), "bronze", FRAME_TONE) for part in ((a, a + frame), (b - frame, b)))


def wash_place(aside, over):
    """The place in the picture of light for a point of the front so far beside and over a lamp."""
    left, low, wide, high = WASH_BOX
    part = lambda far, size: WASH_MARGIN + (far / (2 * WASH_REACH) + 0.5) * (size - 2 * WASH_MARGIN)
    return (left + part(aside, wide)) / PIXELS, (low + part(over, high)) / PIXELS


def washed(along, high):
    """The parts of the front that the lamps over the door light: flush cells within two ends and two heights."""
    for v in DOOR_LAMPS:
        a, b = max(along[0], v - WASH_REACH), min(along[1], v + WASH_REACH)
        low, top = max(high[0], DOOR_LAMP_H - WASH_REACH), min(high[1], DOOR_LAMP_H + WASH_REACH)
        if b - a > 0.01 and top - low > 0.01:
            yield Cell((a, b), (low, top), "ribbed", lamp=v)


def under(corner, line, way=1):
    """The part of an upright outline, places along the wall and heights, that lies under a line, or over it where way is -1."""
    at, high, slope = line
    over = [way * (h - high - slope * (a - at)) for a, h in corner]
    kept = []
    for (p, d), (q, e) in pairwise([*zip(corner, over, strict=True), (corner[0], over[0])]):
        if d <= 0:
            kept.append(p)
        if (d < 0 < e) or (e < 0 < d):
            kept.append(tuple(np.array(p) + (np.array(q) - p) * d / (d - e)))
    return kept


def split(corner, lines):
    """An outline cut along lines, without the parts that are nothing but a line."""
    parts = [corner]
    for line in lines:
        parts = [half for part in parts for half in (under(part, line), under(part, line, -1)) if len(half) > 2]
    return [part for part in parts if len(part) > 2 and np.abs(turned([(*p, 0) for p in part])).max() > 1e-5]


def bands(low, high, cells, rows=()):
    """The heights at which a wall is cut: where a cell begins or ends, at given rows, and where the darkening at the ground changes."""
    rows = sorted({low, high, *(min(max(h, low), high) for h in (*rows, *(h for cell in cells for h in cell.high)))})
    return sorted({*rows, *(h for h in GROUND_ROWS if low < h < high and min(abs(h - r) for r in rows) > 0.05)})


def filled(cells, along, paint):
    """The cells of a row of a wall in order, with plain wall between them."""
    at = along[0]
    for cell in sorted(cells, key=lambda c: c.along):
        yield Cell((at, cell.along[0]), cell.high, paint)
        yield cell
        at = cell.along[1]
    yield Cell((at, along[1]), (0, 0), paint)


def tile(shape, wall, along, high, paint, *, cells=(), lines=(), shadows=()):
    """Lays out a wall between two places and two heights, with its cells. lines cut off its top, shadows darken it."""
    shade = lambda p: min((s.at(wall.along(p), p[2]) for s in shadows), default=1.0)
    ends = [s.end for s in shadows]
    for low, top in pairwise(bands(*high, cells, [h for s in shadows for h in s.rows])):
        here = [c for c in cells if c.high[0] < top - 1e-6 and c.high[1] > low + 1e-6]
        for cell in filled(here, along, paint):
            a, b = cell.along
            if not cell.paint or b - a < 1e-6:
                continue
            corner = [(a, low), (b, low), (b, top), (a, top)]
            for line in lines:
                corner = under(corner, line)
            picture = lambda p, cell=cell: cell.picture(wall.along(p), p[2])
            for part in split(corner, ends) if len(corner) > 2 else ():
                shape.sheet([(*wall.place(s), h) for s, h in part], cell.paint, wall.out, cell.tone, shade=shade, picture=picture)


# ================================================================ hangar
@dataclass(frozen=True)
class Leaf:
    """A door leaf: its two sides, how far it stands behind the front, and its window."""

    v: tuple  # south side, north side
    depth: float
    window: tuple

    @property
    def u(self):
        return self.depth - HALF


def door_leaves(broken):
    """The ten leaves from north to south, or nine for the gate that has to fail."""
    if broken:
        sides = np.linspace(DOOR_V[1], DOOR_V[0], 10)
        return [Leaf((b, a), LEAF_DEPTHS[min(i, 8 - i)], ((a + b) / 2 - 1.5, (a + b) / 2 + 1.5)) for i, (a, b) in enumerate(pairwise(sides))]
    mirrored = [(2 * MIDDLE - b, 2 * MIDDLE - a) for a, b in LEAF_WINDOWS[::-1]]
    sides = pairwise((DOOR_V[1], *JOINTS, DOOR_V[0]))
    return [Leaf((b, a), d, w) for (a, b), d, w in zip(sides, LEAF_DEPTHS + LEAF_DEPTHS[::-1], (*LEAF_WINDOWS, *mirrored), strict=True)]


def floor_height(u):
    """The dark floor before the leaves, which falls outward."""
    return FLOOR_H[0] + (FLOOR_H[1] - FLOOR_H[0]) * (u - FLOOR_OUT) / (LEAF_DEPTHS[-1] - HALF - FLOOR_OUT)


def leaf_cells(leaf, low):
    """The window of a leaf, the dark line where it meets its outer neighbour or the middle, and the dark band under the head."""
    south, north = leaf.v
    deeper = JOINT_LINE if south >= MIDDLE - 0.01 else 0
    ends = [(south, south + JOINT_LINE - deeper), (north - deeper, north)]
    tones = [JOINT_LINE_TONE] * 2
    for k, side in enumerate(leaf.v):
        if abs(side - MIDDLE) < 0.01:
            ends[k], tones[k] = ((side, side + SEAM / 2), (side - SEAM / 2, side))[k], SEAM_TONE
    yield from framed(leaf.window, LEAF_WINDOW_H, "leaf", LEAF_FRAME)
    yield Cell(leaf.v, (HEAD - HEAD_BAND, HEAD), "dark")
    lines = (low, HEAD - HEAD_BAND)
    yield from (Cell(end, lines, "bronze", tone) for end, tone in zip(ends, tones, strict=True) if end[1] - end[0] > 0.01)


def build_door(shape, leaves):
    """The recess with its leaves: their faces and steps, the jambs, the floor and the head's underside."""
    for leaf in leaves:
        low = floor_height(leaf.u)
        shadow = Shadow((0, HEAD, 0), tone=HEAD_TONE, reach=HEAD_REACH)
        tile(shape, facing_u(leaf.u, -1), leaf.v, (low, HEAD), "ribbed", cells=[*leaf_cells(leaf, low)], shadows=[shadow])
    for north, south in pairwise(leaves):
        build_return(shape, north.v[0], (north.u, south.u), -1 if south.u > north.u else 1)
    build_return(shape, DOOR_V[1], (-HALF, leaves[0].u), -1)
    build_return(shape, DOOR_V[0], (-HALF, leaves[-1].u), 1)
    path = [(leaf.u, v) for leaf in leaves for v in leaf.v[::-1]]
    edge = lambda u: [(u, DOOR_V[0]), (u, DOOR_V[1])]
    shape.sheet([(u, v, floor_height(u)) for u, v in (*edge(FLOOR_OUT), *path)], "white", UP, FLOOR_TONES[0])
    shape.sheet([(u, v, HEAD) for u, v in (*edge(-HALF), *path)], "dark", DOWN)
    tile(shape, facing_u(FLOOR_OUT, -1), DOOR_V, (SKIRT, FLOOR_H[0]), "white", cells=[Cell(DOOR_V, (SKIRT, FLOOR_H[0]), "white", FLOOR_TONES[1])])
    for v, way in zip(DOOR_V, (-1, 1), strict=True):
        line, side = (FLOOR_OUT, FLOOR_H[0], (floor_height(-HALF) - FLOOR_H[0]) / (-HALF - FLOOR_OUT)), (FLOOR_OUT, -HALF)
        whole = Cell(side, (SKIRT, FLOOR_H[1]), "white", FLOOR_TONES[1])
        tile(shape, facing_v(v, way), side, (SKIRT, FLOOR_H[1]), "white", cells=[whole], lines=[line])


def build_return(shape, v, u, way):
    """The upright face between two leaves, or between the front and a leaf, in the shade of the head."""
    lines = [[(x, v, height) for x in u] for height in (GROUND_ROWS[-1], HEAD - HEAD_BAND, HEAD)]
    lines = [[(x, v, floor_height(x)) for x in u], *lines]
    for (one, two), (paint, tone) in zip(pairwise(lines), (("bronze", STEP_TONE), ("bronze", STEP_TONE), ("dark", 1.0)), strict=True):
        shape.sheet([*one, *two[::-1]], paint, (0, way, 0), tone)


def build_hangar(broken):
    shape = Shape("hangar")
    leaves = door_leaves(broken)
    build_door(shape, leaves)
    edge, step = (-HALF, HALF), TRIM_HIGH - TRIM_LEAN
    side = roof(HALF) - step
    gable = [(0, RIDGE - step, slope) for slope in (SLOPE, -SLOPE)]
    front = [
        Cell(DOOR_V, (SKIRT, HEAD), None),
        *glazed(NORTH_WINDOW, NORTH_WINDOW_H, "north", "glass"),
        Cell(NORTH_DOOR, (SKIRT, DOOR_HIGH), "bronze", NORTH_DOOR_TONE),
        *washed(edge, (HEAD, RIDGE)),
        *(cell for beside in ((-HALF, DOOR_V[0]), (DOOR_V[1], HALF)) for cell in washed(beside, (0, HEAD))),
    ]
    road = [pane((v - ROAD_WINDOW / 2, v + ROAD_WINDOW / 2), ROAD_WINDOW_H, "road", "glass") for v in ROAD_WINDOWS]
    wide, high = LOUVRE
    road += [Cell((v - wide / 2, v + wide / 2), (LOUVRE_H - high / 2, LOUVRE_H + high / 2), "dark") for v in LOUVRES]
    road.append(Cell(ROAD_DOOR, (SKIRT, DOOR_HIGH), "dark"))
    for way, cells in ((-1, front), (1, road)):
        tile(shape, facing_u(way * HALF, way), edge, (SKIRT, RIDGE), "ribbed", cells=cells, lines=gable)
        tile(shape, facing_v(way * HALF, way), edge, (SKIRT, side), "ribbed")
    build_roof(shape)
    outline = [(-HALF, HALF), (-HALF, DOOR_V[1]), (FLOOR_OUT, DOOR_V[1]), (FLOOR_OUT, DOOR_V[0]), (-HALF, DOOR_V[0])]
    shape.sheet([(*p, SKIRT) for p in (*outline, (-HALF, -HALF), (HALF, -HALF), (HALF, HALF))], "ribbed", DOWN)
    return shape.closed()


def build_roof(shape):
    """The hangar's roof, the upright trim round it, and the step under the trim."""
    out, inner = HALF + TRIM_OUT, TRIM_HIGH - TRIM_LEAN
    at = lambda u, v, down=0.0: (u, v, roof(v) - down)
    for way in (-1, 1):
        eave = way * out
        shape.sheet([at(-out, 0), at(out, 0), at(out, eave), at(-out, eave)], "white", UP)
        shape.sheet([at(-out, eave), at(out, eave), at(out, eave, TRIM_HIGH), at(-out, eave, TRIM_HIGH)], "bronze", (0, way, 0))
        step = [at(-out, eave, TRIM_HIGH), at(out, eave, TRIM_HIGH), at(HALF, way * HALF, inner), at(-HALF, way * HALF, inner)]
        shape.sheet(step, "bronze", DOWN)
        for u in (-1, 1):
            shape.sheet([at(u * out, 0), at(u * out, eave), at(u * out, eave, TRIM_HIGH), at(u * out, 0, TRIM_HIGH)], "bronze", (u, 0, 0))
            step = [at(u * out, 0, TRIM_HIGH), at(u * out, eave, TRIM_HIGH), at(u * HALF, way * HALF, inner), at(u * HALF, 0, inner)]
            shape.sheet([step[0], step[1], step[2]], "bronze", DOWN)
            shape.sheet([step[0], step[2], step[3]], "bronze", DOWN)


def build_ridge_cap():
    """A low cap along the ridge. Its underside, inside the roof, is a steep V."""
    end = HALF + TRIM_OUT + CAP_OUT
    section = ((-CAP_HALF, -0.04), (0, -0.14), (CAP_HALF, -0.04), (CAP_HALF, 0.03), (0, CAP_HIGH), (-CAP_HALF, 0.03))
    return extruded("ridge cap", [(-end, v, RIDGE + h) for v, h in section], (2 * end, 0, 0), "white")


# ================================================================ lamps
def build_lamp(name, at, out, outline, parts):
    """A lamp on a wall, level all along. outline is its form from above: metres to the side and out from the wall.

    parts are its two heights, the piece of the outline that holds the lens, the lens, both as two places to the side and two out,
    the rest of the outline, the name of its spot of light, and how deep the lens hangs under the head: all its sides burn.
    """
    (low, high), head, lens, rest, light, deep = parts
    shape, out = Shape(name), np.array([*out, 0.0])
    aside = np.array([-out[1], out[0], 0])
    point = lambda s, o, h: np.array([*at, h]) + s * aside + o * out
    square = lambda box: [(box[0][i], box[1][j]) for i, j in ((0, 0), (1, 0), (1, 1), (0, 1))]
    shape.sheet([point(s, o, high) for s, o in outline], "dark", UP)
    foot = [point(s, o, low) for s, o in outline]
    foot = foot if turned(foot)[2] > 0 else foot[::-1]
    for a, b in pairwise([*foot, foot[0]]):
        shape.sheet([a, b, b + [0, 0, high - low], a + [0, 0, high - low]], "dark")
    edge, glass = ([point(s, o, low) for s, o in square(box)] for box in (head, lens))
    for i in range(4):
        j = (i + 1) % 4
        shape.sheet([edge[i], edge[j], glass[j], glass[i]], "dark", DOWN)
    burns, hang = (lambda _: spot(light)), np.array([0, 0, -deep])
    shape.sheet([p + hang for p in glass], "lamp", DOWN, picture=burns)
    for i in range(4 if deep else 0):
        a, b = glass[i], glass[(i + 1) % 4]
        shape.sheet([a, b, b + hang, a + hang], "lamp", (a + b) / 2 - np.mean(glass, axis=0), picture=burns)
    if rest:
        shape.sheet([point(s, o, low) for s, o in square(rest)], "dark", DOWN)
    return shape.closed()


def arm_lamp(at, out, h, light):
    """An arm that carries a flat head. The lens lies in its underside, but over the door, where the lamps burn, it hangs under it."""
    arm, half, neck = ARM / 2, LAMP_HEAD[0] / 2, ARM_LONG - LAMP_HEAD[1]
    outline = [(-arm, -SUNK), (-arm, neck), (-half, neck), (-half, ARM_LONG), (half, ARM_LONG), (half, neck), (arm, neck), (arm, -SUNK)]
    (wide, long), deep = (LAMP_HEAD, HANG_DEEP) if light == "arm" else (ARM_LENS, 0.0)
    wide, long, middle = wide / 2, long / 2, neck + LAMP_HEAD[1] / 2
    lens = ((-wide, wide), (middle - long, middle + long))
    parts = ((h - arm, h + arm), ((-half, half), (neck, ARM_LONG)), lens, ((-arm, arm), (-SUNK, neck)), light, deep)
    return build_lamp("lamps on arms", at, out, outline, parts)


def box_lamp(u, v, h, light):
    """A box on a wall toward the ramp, with the lens under it."""
    wide, deep, high = BOX_LAMP
    side, reach = (-wide / 2, wide / 2), (-SUNK, deep)
    outline = [(side[0], reach[0]), (side[0], reach[1]), (side[1], reach[1]), (side[1], reach[0])]
    lens = ((-BOX_LENS[0] / 2, BOX_LENS[0] / 2), ((deep - BOX_LENS[1]) / 2, (deep + BOX_LENS[1]) / 2))
    parts = ((h - high / 2, h + high / 2), (side, reach), lens, None, light, 0.0)
    return build_lamp("box lamps", (u, v), (-1, 0), outline, parts)


def box_places():
    """Every box lamp: u and v on its wall, its height and its light. The one on the hangar is never seen lit."""
    yield from ((WING_U, v, BOX_LAMP_H, "box") for v in BOX_LAMPS)
    yield (*SMALL_LAMP, "black")


def lamp_places():
    """Every lamp on an arm: the foot of its arm, the way it points, its height and its light. The dusk film shows only those over the door lit."""
    yield from (((-HALF, v), (-1, 0), DOOR_LAMP_H, "arm") for v in DOOR_LAMPS)
    yield from (((u, -HALF), (0, -1), SOUTH_LAMP_H, "black") for u in SOUTH_LAMPS)
    yield from (((NORTH_DECK[0][0] if v > BLOCK_V[1] else SOUTH_DECK[0][0], v), (-1, 0), DECK_LAMP_H, "black") for v in DECK_LAMPS)


# ================================================================ the terminal's block
def inset(depth, high):
    """The block's outline, moved in by a distance, at a height or at a function of u and v."""
    (u0, u1), (v0, v1), (u2, v2) = BLOCK_U, BLOCK_V, BLOCK_STEP
    south, step, north = v0 + depth, v2 - depth, v1 - depth
    places = ((u0 + depth, south), (u1 - depth, south), (u1 - depth, step), (u2 - depth, step), (u2 - depth, north), (u0 + depth, north))
    return [np.array([u, v, high(u, v) if callable(high) else high]) for u, v in places]


def block_deck(u, v):
    """The deck behind the rim falls evenly away from the ramp and from the south, as the cab looks."""
    (u0, u1), (v0, v1) = BLOCK_U, BLOCK_V
    return DECK_H - DECK_FALL * ((u - u0) / (u1 - u0) + (v - v0) / (v1 - v0)) / 2


def build_block():
    """The pale block: its ground floor set back on the ramp side, and a deck behind a rim."""
    shape = Shape("block")
    u0, (v0, v1) = BLOCK_U[0], BLOCK_V
    top = (BLOCK_TOP - COPING, BLOCK_TOP)
    coping = lambda along: Cell(along, top, "bronze", COPING_TONE)
    (south, north), rows = BLOCK_WINDOW
    middle = (south + north) / 2
    halves = [cell for part, turn in (((south, middle), False), ((middle, north), True)) for cell in glazed(part, rows, "block", flip=turn)]
    joints = [Cell((v - BLOCK_JOINT / 2, v + BLOCK_JOINT / 2), (BLOCK_WINDOW[1][1], top[0]), "block", JOINT_TONE) for v in BLOCK_JOINTS]
    tile(shape, facing_u(u0, -1), BLOCK_V, (NOTCH[0], BLOCK_TOP), "block", cells=[*halves, *joints, coping(BLOCK_V)])
    low = [cell for along in GROUND_WINDOWS for cell in glazed(along, GROUND_WINDOW_H, "low")]
    tile(shape, facing_u(GROUND_U, -1), BLOCK_V, (SKIRT, NOTCH[1]), "block", cells=low, shadows=[Shadow((0, NOTCH[1], 0))])
    shape.sheet([(u, v, h) for u, v, h in ((u0, v0, NOTCH[0]), (u0, v1, NOTCH[0]), (GROUND_U, v1, NOTCH[1]), (GROUND_U, v0, NOTCH[1]))], "dark", DOWN)
    build_block_sides(shape, coping)
    for v, way in ((v0, -1), (v1, 1)):
        corner = ((u0, NOTCH[0]), (GROUND_U, NOTCH[1]), (GROUND_U, top[0]), (u0, top[0]))
        shape.sheet([(u, v, h) for u, h in corner], "block", (0, way, 0))
        tile(shape, facing_v(v, way), (u0, GROUND_U), top, "bronze", cells=[coping((u0, GROUND_U))])
    rings = [inset(0, BLOCK_TOP), inset(RIM, BLOCK_TOP), inset(*DROP), inset(DECK_IN, block_deck)]
    for (outer, inner), paint in zip(pairwise(rings), ("bronze", "white", "white"), strict=True):
        for i in range(len(outer)):
            j = (i + 1) % len(outer)
            shape.sheet([outer[i], outer[j], inner[j]], paint, UP)
            shape.sheet([outer[i], inner[j], inner[i]], paint, UP)
    shape.sheet(rings[-1], "white", UP)
    foot = [(GROUND_U, v0), *((u, v) for u, v, _ in inset(0, SKIRT)[1:-1]), (GROUND_U, v1)]
    shape.sheet([(*p, SKIRT) for p in foot], "block", DOWN)
    return shape.closed()


def build_block_sides(shape, coping):
    """The south wall, the stepped road end and the north wall. Inside the hangar the south wall has the hangar's paint, or it shows at the corner."""
    (_, u1), (v0, v1), (u2, v2) = BLOCK_U, BLOCK_V, BLOCK_STEP
    south = [cell for h in SOUTH_WINDOW_H for cell in glazed(SOUTH_WINDOW, h, "south_dark")]
    south.append(Cell((-HALF, u1), (SKIRT, HIDDEN_TOP), "bronze"))
    walls = (
        (facing_v(v0, -1), (GROUND_U, u1), south),
        (facing_u(u1, 1), (v0, v2), [pane(BLOCK_ROAD_WINDOW, h, "road") for h in BLOCK_ROAD_WINDOW_H]),
        (facing_v(v2, 1), (u2, u1), []),
        (facing_u(u2, 1), (v2, v1), []),
        (facing_v(v1, 1), (GROUND_U, u2), []),
    )
    for wall, along, cells in walls:
        tile(shape, wall, along, (SKIRT, BLOCK_TOP), "block", cells=[*cells, coping(along)])


def build_entrance():
    """The glass box under the deck, with doors in its sides and a plain band over the glass. Its walls end inside the deck and the block."""
    shape = Shape("entrance box")
    rest, front = (SKIRT, BOX_TOP), [*glazed(BOX_V, (SKIRT, BOX_GLASS), "box")]
    doors = [*glazed((BOX_U[0], BOX_DOOR), (SKIRT, BOX_GLASS), "door")]
    shadow = Shadow((0, SOUTH_DECK[2][0], 0), above=SOUTH_DECK[2][0] + 0.1)
    for v, way in zip(BOX_V, (-1, 1), strict=True):
        tile(shape, facing_v(v, way), BOX_U, rest, "block", cells=doors, shadows=[shadow])
    tile(shape, facing_u(BOX_U[0], -1), BOX_V, rest, "block", cells=front, shadows=[shadow])
    tile(shape, facing_u(BOX_U[1], 1), BOX_V, (SKIRT, BOX_TOP), "block")
    corners = [(BOX_U[i], BOX_V[j]) for i, j in ((0, 0), (1, 0), (1, 1), (0, 1))]
    shape.sheet([(*p, SKIRT) for p in corners], "block", DOWN)
    pit = (*np.mean(corners, axis=0), BOX_PIT)
    for a, b in pairwise([*corners, corners[0]]):
        shape.sheet([(*a, BOX_TOP), (*b, BOX_TOP), pit], "dark", UP)
    return shape.closed()


# ================================================================ the terminal's wing
class Wing:
    """The wing and its slanting roof, as one closed shape: walls up to the soffit, then the slab."""

    def __init__(self, level):
        self.fall = 0.0 if level else (ROOF_H[0] - ROOF_H[1]) / (ROOF_V[1] - ROOF_V[0])
        self.shape = Shape("wing")
        block, inner = BLOCK_V[1], WING_U + SUNK
        # Seen from above. The wall steps 0.03 m into the block where the two meet, so that their ramp walls, in one plane, never overlap.
        self.walls = [(WING_U, block), (inner, block), (inner, block - SUNK), *WING_ROAD, (WING_U, WING_V)]
        self.lap = [(ROOF_U, ROOF_V[0]), (inner, ROOF_V[0])]
        self.eave = [(ROOF_ROAD[0], block - SUNK), (ROOF_ROAD[1], ROOF_V[1]), (ROOF_U, ROOF_V[1])]
        self.build_walls()
        self.build_roof()
        self.shape.closed()

    def top(self, v):
        return ROOF_H[0] - self.fall * (v - ROOF_V[0])

    def soffit(self, u, v, wall):
        """The slab's foot, and 0.05 m over it at the wall."""
        return u, v, self.top(v) - ROOF_THICK + (SOFFIT_RISE if wall else 0)

    def build_walls(self):
        shape, line = self.shape, (0, self.soffit(0, 0, True)[2], -self.fall)
        ramp = [*glazed(*WING_WINDOW, "wing"), *glazed(*SQUARE_WINDOW, "square"), *glazed(WING_GLASS[0], (SKIRT, WING_GLASS[1]), "ground")]
        deck = Shadow((0, NORTH_DECK[2][0], 0), above=NORTH_DECK[2][1] + 0.02)
        tile(shape, facing_u(WING_U, -1), (BLOCK_V[1], WING_V), (SKIRT, 12), "wing", cells=ramp, lines=[line], shadows=[deck, Shadow(line)])
        names = ["side_lit" if i in OUTER_LIT else "side_dark" for i in range(len(OUTER_WINDOWS))]
        outer = [cell for along, name in zip(OUTER_WINDOWS, names, strict=True) for cell in glazed(along, OUTER_WINDOW_H, name)]
        outer_top = self.soffit(0, WING_V, True)[2]
        outer += [Cell((u - PIPE / 2, u + PIPE / 2), (SKIRT, outer_top), "dark") for u in PIPES]
        tile(shape, facing_v(WING_V, 1), (WING_U, WING_ROAD[1][0]), (SKIRT, outer_top), "wing", cells=outer, shadows=[Shadow((0, outer_top, 0))])
        self.build_road_wall()
        block, inner = BLOCK_V[1], WING_U + SUNK
        tile(shape, facing_v(block, -1), (WING_U, inner), (SKIRT, self.soffit(0, block, True)[2]), "wing")
        tile(shape, facing_u(inner, -1), (block - SUNK, block), (SKIRT, 12), "wing", lines=[line])
        tile(shape, facing_v(block - SUNK, -1), (inner, WING_ROAD[0][0]), (SKIRT, self.soffit(0, block - SUNK, True)[2]), "wing")
        shape.sheet([(*p, SKIRT) for p in self.walls], "wing", DOWN)

    def build_road_wall(self):
        """Four windows at equal steps and a glass door in the middle (S)."""
        start, end = WING_ROAD
        long = math.dist(start, end)
        middles = [long * (i + 0.5) / WING_ROAD_WINDOWS for i in range(WING_ROAD_WINDOWS)]
        half, names = WING_ROAD_WINDOW / 2, ["side_lit" if i in ROAD_LIT else "side_dark" for i in range(WING_ROAD_WINDOWS)]
        cells = [cell for m, name in zip(middles, names, strict=True) for cell in glazed((m - half, m + half), WING_ROAD_WINDOW_H, name)]
        wide, high = WING_ROAD_DOOR
        cells += glazed(((long - wide) / 2, (long + wide) / 2), (SKIRT, high), "glass_door")
        low, slope = self.soffit(0, start[1], True)[2], -self.fall * (end[1] - start[1]) / long
        line, canopy = (0, low, slope), Shadow((0, CANOPY_H[0], 0), above=CANOPY_H[1])
        tile(self.shape, slanting(start, end), (0, long), (SKIRT, 12), "wing", cells=cells, lines=[line], shadows=[canopy, Shadow(line)])

    def build_roof(self):
        shape, block = self.shape, BLOCK_V[1]
        rim = [*self.lap, (WING_U + SUNK, block - SUNK), *self.eave]
        high = lambda p: (*p, self.top(p[1]))
        low = lambda p: self.soffit(*p, False)
        shape.sheet([high(p) for p in rim], "grey", UP)
        bend, near = (self.soffit(u, ROOF_V[0], True) for u in (WING_U, WING_U + SUNK))
        hidden = self.soffit(WING_U + SUNK, block - SUNK, True)
        shape.sheet([low(rim[0]), bend, near, high(rim[1]), high(rim[0])], "bronze", (0, -1, 0), FASCIA_TONE)
        shape.sheet([near, hidden, high(rim[2]), high(rim[1])], "bronze", (1, 0, 0), FASCIA_TONE)
        first = self.soffit(*WING_ROAD[0], True)
        shape.sheet([hidden, first, low(rim[3]), high(rim[3]), high(rim[2])], "bronze", (0, -1, 0), FASCIA_TONE)
        for a, b, way in ((rim[3], rim[4], (1, 1, 0)), (rim[4], rim[5], (0, 1, 0)), (rim[5], rim[0], (-1, 0, 0))):
            shape.sheet([low(a), low(b), high(b), high(a)], "bronze", way, FASCIA_TONE)
        # The fascia's paint: in the dark one, the soffit's hidden edge drew a row of dashes along the fascia's foot from the cab.
        wall = [self.soffit(*p, True) for p in ((WING_U, WING_V), WING_ROAD[1], WING_ROAD[0])]
        shape.sheet([low(rim[0]), bend, wall[0]], "bronze", DOWN, FASCIA_TONE)
        shape.sheet([low(rim[0]), wall[0], low(rim[5])], "bronze", DOWN, FASCIA_TONE)
        shape.sheet([bend, near, self.soffit(WING_U + SUNK, block, True), self.soffit(WING_U, block, True)], "bronze", DOWN, FASCIA_TONE)
        for one, two, three in ((wall[0], wall[1], low(rim[4])), (wall[0], low(rim[4]), low(rim[5])), (wall[1], wall[2], low(rim[3]))):
            shape.sheet([one, two, three], "bronze", DOWN, FASCIA_TONE)
        shape.sheet([wall[1], low(rim[3]), low(rim[4])], "bronze", DOWN, FASCIA_TONE)


# ================================================================ deck, posts, rail, stair, road canopy
def build_decks(one_line):
    """Both parts of the deck. Their undersides rise 0.05 m to the wall."""
    for ((u0, u1), (v0, v1), (low, high)), stepped in ((SOUTH_DECK, False), (NORTH_DECK, True)):
        u0 = SOUTH_DECK[0][0] if one_line else u0
        outline = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
        if stepped:
            wall = WING_V - SUNK
            outline = [(u0, v0), (u1, v0), (u1, wall), (LANDING_END, wall), (LANDING_END, v1), (u0, v1)]
        rise = lambda u, v, a=u0, b=u1, foot=low: foot + SOFFIT_RISE * (u - a) / (b - a)
        yield slab("deck", outline, rise, high, ("ribbed", "bronze", "dark"))


def build_posts():
    half, (wide, foot) = POST / 2, FOOT
    ground = [SKIRT, *GROUND_ROWS]
    for at in FOOTED_POSTS:
        top = (NORTH_DECK if at[1] > BLOCK_V[1] else SOUTH_DECK)[2][0]
        levels = [*((wide / 2, h) for h in (*ground[:4], foot - FOOT_LEAN)), (half, foot), (half, top + 0.02), (0, top + 0.2)]
        yield square_post("deck posts", at, levels, "dark", "block")
    # M: black in both close photos, 0.02 to 0.2 of the block's wall.
    rest = (("deck posts", PLAIN_POSTS, NORTH_DECK[2][0], half, "dark"), ("canopy posts", CANOPY_POSTS, CANOPY_H[0], CANOPY_POST / 2, "bronze"))
    for name, places, top, side, paint in rest:
        for at in places:
            yield square_post(name, at, [*((side, h) for h in (*ground, top + 0.06)), (0, top + 0.25)], paint)


def bar(name, path, thick, aside=0.0):
    """A square bar along a line of points, mitred at its bends, or so far to the left of it."""
    path = [np.array(p, float) for p in path]
    ways = [normalised((b - a) * [1, 1, 0]) for a, b in pairwise(path)]
    rings = []
    for k, p in enumerate(path):
        before, after = (np.array([-w[1], w[0], 0]) for w in (ways[max(k - 1, 0)], ways[min(k, len(ways) - 1)]))
        left = (before + after) / (1 + before @ after)
        rings.append([p + left * (aside + s * thick / 2) + [0, 0, z * thick / 2] for s, z in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    return chain(name, rings, "dark")


def rail_post(at, low, high):
    half = RAIL_POST / 2
    return square_post("rail", at, [(0, low - 0.09), (half, low - 0.03), (half, high), (0, high + 0.035)], "dark")


def build_rail():
    deck = lambda v: (NORTH_DECK if v > BLOCK_V[1] - 0.05 else SOUTH_DECK)[2][1]
    top = RAIL_TOP - RAIL_BAR / 2
    yield bar("rail", [(*p, top) for p in RAIL_PATH], RAIL_BAR)
    yield bar("rail", [(*p, (deck(35) + RAIL_TOP) / 2) for p in RAIL_PATH], RAIL_LOW_BAR, -LOW_BAR_IN)
    yield from (rail_post(p, deck(p[1]), RAIL_TOP - RAIL_BAR + 0.01) for p in rail_places())


def rail_places():
    """Where the posts of the deck's rail stand: at each bend, and at even steps between."""
    places = [RAIL_PATH[0]]
    for a, b in pairwise(RAIL_PATH):
        count = max(1, round(math.dist(a, b) / RAIL_EVERY))
        places += [tuple(np.array(a) + (np.array(b) - a) * i / count) for i in range(1, count + 1)]
    return places


def build_stair():
    """Two stringers with one sloped slab between them, down to the ground and on as a skirt, and a rail on each side."""
    (u0, u1), (v0, v1), (thick, deep) = STAIR_U, STAIR_V, STRINGER
    slope = STAIR_TOP / (u0 - u1)
    line = lambda u, down=0.0: STAIR_TOP + slope * (u - u0) - down
    heel = u1 - 0.45
    side = [(u0, line(u0)), (u0, line(u0, deep)), (heel, line(heel, deep)), (heel, SKIRT), (u1, SKIRT), (u1, 0.0)]
    for v in (v0, v1 - thick):
        yield extruded("stair", [(u, v, h) for u, h in side], (0, thick, 0), "dark")
    step, start, end = 0.06, u0 + 0.03, u1 + 0.4
    tread = [(start, line(start, step)), (start, line(start, step + STAIR_SLAB)), (end, line(end, step + STAIR_SLAB)), (end, line(end, step))]
    yield extruded("stair", [(u, v0 + thick - 0.02, h) for u, h in tread], (0, v1 - v0 - 2 * thick + 0.04, 0), "dark")
    posts = np.linspace(*STAIR_POST_U, STAIR_POSTS)
    for v in (v0 + thick / 2, v1 - thick / 2):
        for lift, size, aside in ((STAIR_RAIL, RAIL_BAR, 0), (STAIR_RAIL / 2, RAIL_LOW_BAR, LOW_BAR_IN)):
            yield bar("stair", [(u, v, line(u) + lift) for u in (u0 + 0.12, posts[-1] + 0.1)], size, aside)
        yield from (rail_post((u, v), line(u) - 0.05, line(u) + STAIR_RAIL - 0.04) for u in posts)


def canopy_outline():
    """The road canopy seen from above: a smooth curve through the brief's four points, and its back 0.03 m inside the walls and the block's step."""
    front = np.array(CANOPY_FRONT)
    far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(front, axis=0), axis=1))])
    curve = [np.polyfit(far, front[:, k], 3) for k in (0, 1)]
    points = [tuple(float(np.polyval(c, t)) for c in curve) for t in np.linspace(0, far[-1], CANOPY_PARTS + 1)[1:]]
    side, (wall, step), (a, b) = BLOCK_U[1] - SUNK, np.subtract(BLOCK_STEP, SUNK), WING_ROAD
    way = normalised(np.subtract(b, a))
    inside = SUNK * np.array([-way[1], way[0]])
    back = [tuple(np.array(b) + inside - 0.1 * way), tuple(np.array(a) + inside)]
    return [(wall, step), (side, step), (side, front[0][1]), *points, (CANOPY_BACK, front[-1][1]), *back, (wall, BLOCK_V[1] - 0.10)]


def build_canopy():
    outline = canopy_outline()
    us = [u for u, _ in outline]
    rise = lambda u, v: CANOPY_H[0] + 2 * SOFFIT_RISE * (max(us) - u) / (max(us) - min(us))
    return slab("road canopy", outline, rise, CANOPY_H[1], ("bronze", "white", "dark"), curve=range(2, CANOPY_PARTS + 3))


def build_aerial():
    half, foot = AERIAL_THICK / 2, block_deck(*AERIAL)
    return square_post("aerial", AERIAL, [(0, foot - 0.12), (half, foot - 0.05), (half, AERIAL_TOP)], "dark")


# ================================================================ putting it together
def shapes(broken):
    yield build_hangar(broken == "leaves")
    yield build_ridge_cap()
    yield from (arm_lamp(*place) for place in lamp_places())
    yield build_block()
    yield build_entrance()
    yield Wing(broken == "roof").shape
    yield from (box_lamp(*place) for place in box_places())
    yield from build_decks(broken == "deck")
    yield from build_posts()
    yield from build_rail()
    yield from build_stair()
    yield build_canopy()
    yield build_aerial()


# ================================================================ pictures and materials
def draw_ribs():
    """The relief of the ribbed walls: narrow upright ribs, alike all the way up."""
    scale = PIXELS / RIB_TILE
    at = [(k + 0.5) * PIXELS / RIBS for k in range(RIBS)]
    rib = np.max([textures.line(PIXELS, p, RIB_WIDE / 2 * scale, RIB_SOFT * scale) for p in at], axis=0)
    return textures.normal_map(np.tile(RIB_DEEP * rib, (PIXELS, 1)), RIB_TILE, RIB_TILE)


def draw_boards():
    """The relief of the boarded walls: a groove at every joint, and each board leaning a little of its own."""
    lean = np.random.default_rng(695).uniform(-BOARD_LEAN, BOARD_LEAN, BOARDS)
    place = (np.arange(PIXELS) + 0.5) / PIXELS * BOARDS
    board = place.astype(int)
    face = (lean - lean.mean())[board] * (place - board - 0.5) * BOARD_TILE / BOARDS
    grooves = [textures.line(PIXELS, k * PIXELS / BOARDS, GROOVE / 2 * PIXELS / BOARD_TILE, 1.0) for k in range(BOARDS)]
    relief = face - GROOVE_DEEP * np.max(grooves, axis=0)
    return textures.normal_map(np.tile(relief[:, None], (1, PIXELS)), BOARD_TILE, BOARD_TILE)


def draw_window(window, chance):
    """One window: its colour by day in sRGB and its light at night, linear. Frame, bars and reveal are dark and give no light."""
    (_, _, wide, high), (long, tall), (south, north, head) = window.box, window.size, window.reveal
    x, y = (np.arange(wide) + 0.5) / wide * long, (np.arange(high) + 0.5) / high * tall
    bar = lambda at, bars, pixel: np.max([np.clip((w / 2 - np.abs(at - p)) / pixel + 0.5, 0, 1) for p, w in bars], axis=0)
    ends = lambda low, top: ((low, 2 * window.edge), (top, 2 * window.edge))
    across, up = long / wide, tall / high
    frame = np.maximum(
        bar(x, (*window.uprights, *ends(south, long - north)), across)[None, :], bar(y, (*window.levels, *ends(0, tall - head)), up)[:, None]
    )
    hidden = np.maximum(bar(x, ((0, 2 * south), (long, 2 * north)), across)[None, :] * (south + north > 0), (y > tall - head)[:, None])
    pane, part = np.searchsorted([p for p, _ in window.uprights], x), (y / tall)[:, None, None]
    vary = lambda least: chance.uniform(least, 1.0, len(window.uprights) + 1)[pane][None, :, None]
    day = (textures.rgb(SILL) + (textures.rgb(TOP_OF_PANE) - textures.rgb(SILL)) * part) * vary(0.90)
    night = (np.zeros(3) + window.light) * (AT_SILL + (1 - AT_SILL) * part) * vary(0.93)
    day = textures.blend(textures.blend(day, textures.rgb(window.frame), frame), textures.rgb(REVEAL), hidden)
    return day, night * ((1 - frame) * (1 - hidden))[..., None]


def draw_wash():
    """The light of a lamp on the front, fading softly to nothing at WASH_REACH below and beside it and at WASH_OVER above."""
    _, _, wide, high = WASH_BOX
    along = lambda count: ((np.arange(count) + 0.5) - count / 2) / (count / 2 - WASH_MARGIN)
    aside, over = np.meshgrid(along(wide), along(high))
    far = np.clip(np.hypot(aside, np.where(over > 0, over * WASH_REACH / WASH_OVER, over)), 0, 1)
    return ((0.5 + 0.5 * np.cos(np.pi * far)) ** WASH_POWER)[..., None] * WASH * WASH_COLOUR


def draw_glass(broken):
    """The windows by day, and all light at night: the same windows lit, the wash and the even spots."""
    chance = np.random.default_rng(38)
    day, night = textures.blank(PIXELS, PIXELS, textures.rgb(FRAME)), np.zeros((PIXELS, PIXELS, 3))
    for window in TILES.values():
        left, low, wide, high = window.box
        place = slice(low, low + high), slice(left, left + wide)
        day[place], night[place] = draw_window(window, chance)
    left, low, wide, high = WASH_BOX
    night[low : low + high, left : left + wide] = draw_wash() * (2 if broken == "light" else 1)
    for left, colour in SPOTS.values():
        night[SPOT_LOW[0] : sum(SPOT_LOW), left : left + SPOT] = colour
    return day, np.floor(textures.to_srgb(night) * 255) / 255  # rounded down, so that no pixel passes the brief's level


def make_materials(broken):
    day, night = draw_glass(broken)
    light, glass = textures.image("light", night), textures.image("glass", day)
    boards = textures.image("boards", draw_boards(), data=True)
    more = {key: {"normal": boards} for key in ("block", "wing")} | {key: {"base": glass, "glow_image": light} for key in ("hall", "glass")}
    more |= {"lamp": {"glow_image": light}, "ribbed": {"glow_image": light, "normal": textures.image("ribs", draw_ribs(), data=True)}}
    made = {}
    for key, (name, colour, rough, shine) in PAINTS.items():
        glossy = {"reflection": GLASS_FACTOR, "tint": (shine / GLASS_FACTOR,) * 3} if shine > 1 else {}
        made[key] = textures.material(name, colour, rough, **glossy, **more.get(key, {}))
    read_light_apart(made["ribbed"], light)
    return made


def read_light_apart(material, light):
    """Lets the ribbed material read the picture of light through the second set of texture coordinates."""
    nodes, links = material.node_tree.nodes, material.node_tree.links
    for picture in [n for n in nodes if n.type == "TEX_IMAGE"]:
        places = nodes.new("ShaderNodeUVMap")
        places.uv_map = "Light" if picture.image == light else "UVMap"
        links.new(places.outputs["UV"], picture.inputs["Vector"])


def tidy_places(path):
    """Takes the second set of texture coordinates from the materials that do not read it: the exporter writes both for all."""
    raw = path.read_bytes()
    size = struct.unpack("<I", raw[12:16])[0]
    tree, rest = json.loads(raw[20 : 20 + size]), raw[20 + size :]
    for part in (p for mesh in tree["meshes"] for p in mesh["primitives"]):
        if tree["materials"][part["material"]]["name"] != PAINTS["ribbed"][0]:
            part["attributes"].pop("TEXCOORD_1", None)
    text = json.dumps(tree, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    path.write_bytes(struct.pack("<4sIII4s", b"glTF", 2, 20 + len(text) + len(rest), len(text), b"JSON") + text + rest)


def dress(solid):
    """Lays ribs and boards by the metre, seen square on, and returns every corner's place in the picture of light."""
    lights = []
    for t, (ids, paint, light, normals, shades) in enumerate(solid.triangles):
        lights += light
        if paint in TILED:
            across = int(np.argmax(np.abs(normals[0])))
            axes = [k for k in range(3) if k != across]
            solid.triangles[t] = ids, paint, [tuple(solid.points[i][k] / TILED[paint] for k in axes) for i in ids], normals, shades
    return lights


def build(broken):
    solids, lights, counts = [], [], Counter()
    for solid in shapes(broken):
        lights += dress(solid)
        solids.append(solid)
        counts[solid.name] += len(solid.triangles)
    print("PARTS, triangles", dict(counts))
    built = to_object("kapc skyservice", solids, make_materials(broken))
    built.data.uv_layers.new(name="Light").data.foreach_set("uv", np.asarray(lights, "f").ravel())
    built.data.uv_layers.active_index = 0
    return built


# ================================================================ gates: the brief's, on the file read back from disk
def box_of(wall, along, high):
    """The box round a stretch of a wall."""
    (u0, v0), (u1, v1) = (wall.place(s) for s in along)
    return np.array([min(u0, u1), min(v0, v1), high[0], max(u0, u1), max(v0, v1), high[1]])


def window_places():
    """Every window of the terminal and the one north of the door.

    Each has its wall, its two ends, its two heights, its borders at both ends, sill and head, and how many panes it has.
    """
    ramp, plain = facing_u(WING_U, -1), (0.28, 0.28, 0.08, 0.18)
    yield "window wall of the block", ramp, *BLOCK_WINDOW, (0.30, 0.30, 0.10, 0.20), 8
    yield "window wall of the wing", ramp, *WING_WINDOW, (0.20, 0.28, 0.08, 0.18), 14
    yield "square window", ramp, *SQUARE_WINDOW, plain, 2
    yield "wing's ground floor", ramp, WING_GLASS[0], (0, WING_GLASS[1]), (0.23, 0.23, 0.08, 0.18), 12
    yield from ((f"block's ground floor at v {a[0]}", facing_u(GROUND_U, -1), a, GROUND_WINDOW_H, plain, 2) for a in GROUND_WINDOWS)
    yield "entrance, front", facing_u(BOX_U[0], -1), BOX_V, (0, BOX_GLASS), (0.10, 0.10, 0.10, 0.10), 6
    yield from ((f"entrance, side at v {v}", facing_v(v, 1), (BOX_U[0], BOX_DOOR), (0, BOX_GLASS), (0.12, 0.12, 0.20, 0.12), 4) for v in BOX_V)
    yield from ((f"block's south side at h {h[0]}", facing_v(BLOCK_V[0], -1), SOUTH_WINDOW, h, plain, 4) for h in SOUTH_WINDOW_H)
    yield from ((f"wing's outer side at u {a[0]}", facing_v(WING_V, 1), a, OUTER_WINDOW_H, plain, 2) for a in OUTER_WINDOWS)
    yield "window north of the door", facing_u(-HALF, -1), NORTH_WINDOW, NORTH_WINDOW_H, plain, 4
    slant, long, half = slanting(*WING_ROAD), math.dist(*WING_ROAD), WING_ROAD_WINDOW / 2
    for i in range(WING_ROAD_WINDOWS):
        middle = long * (i + 0.5) / WING_ROAD_WINDOWS
        yield f"road side, window {i + 1}", slant, (middle - half, middle + half), WING_ROAD_WINDOW_H, plain, 2
    (wide, high), edges = WING_ROAD_DOOR, (0.10, 0.10, 0.10, 0.10)
    yield "road side, glass door", slant, ((long - wide) / 2, (long + wide) / 2), (0, high), edges, 2
    for h in BLOCK_ROAD_WINDOW_H:
        yield f"road side, block at h {h[0]}", facing_u(BLOCK_U[1], 1), BLOCK_ROAD_WINDOW, h, (0, 0, 0, 0), 1


class Gates:
    """Asks the finished file questions in the brief's own frame."""

    def __init__(self, path):
        self.model = glb.Glb(path)
        self.report, self.probe = measure.Report(), measure.Probe(self.model)
        self.parts = [self.model.corners[p["triangles"]].reshape(-1, 3) for p in measure.shells(self.model)]
        self.boxes = np.array([[*c.min(0), *c.max(0)] for c in self.parts])

    def met(self, start, way):
        """The place a ray meets and the material there. Nothing met gives numbers out of reach."""
        hit = self.probe.hit(start, way)
        return (np.full(3, -999.0), None) if hit is None else (hit[0], hit[1])

    def down(self, u, v, start=60.0):
        return self.met((u, v, start), DOWN)[0][2]

    def is_made_of(self, name, got, wanted):
        self.report.near(f"{name}: {wanted}, found {got}", int(got == wanted), 1, 0)

    def cells(self, *materials):
        """The box round each piece of a material: triangles that share corners make one piece."""
        wanted = [self.model.material_named(m) for m in materials]
        corners = self.model.corners[np.isin(self.model.material, wanted)]
        _, ids = np.unique(corners.reshape(-1, 3).round(3), axis=0, return_inverse=True)
        ids, group = ids.reshape(-1, 3), np.arange(ids.max() + 1)
        while True:
            lowest = group[ids].min(1)
            after = group.copy()
            np.minimum.at(after, ids.ravel(), np.repeat(lowest, 3))
            if (after == group).all():
                break
            group = after
        of = group[ids[:, 0]]
        return np.array([[*corners[of == g].min((0, 1)), *corners[of == g].max((0, 1))] for g in np.unique(of)])

    def family(self, name, found, wanted, reach=0.10):
        """Every member of a family stands in its place, and there is none beside them."""
        found, wanted = np.atleast_2d(found), np.atleast_2d(np.array(wanted, float))
        self.report.near(f"{name}, how many", len(found), len(wanted), 0)
        if found.size:
            apart = np.abs(found[:, None] - wanted[None]).max(2)
            self.report.at_most(f"{name}, farthest from its place", float(max(apart.min(0).max(), apart.min(1).max())), reach)

    # ------------------------------------------------ GS1 to GS3: extent and roofs
    def extent(self):
        """The lamps on the deck's south part reach farthest toward the ramp and are measured alone."""
        lamps = self.boxes[:, 0] < -42.5
        rest = self.boxes[~lamps]
        for i, name, target in ((0, "u", -41.8), (1, "v", -31.5), (2, "h", SKIRT)):
            self.report.near(f"GS1 extent: lowest {name}", rest[:, i].min(), target, 0.10)
        for i, name, target in ((3, "u", 30.6), (4, "v", 54.05), (5, "h", 13.1)):
            self.report.near(f"GS1 extent: highest {name}", rest[:, i].max(), target, 0.10)
        self.report.near("GS1 lamps on the deck's south edge reach out to u", self.boxes[lamps][:, 0].min(), -42.8, 0.10)
        feet = self.boxes[self.boxes[:, 2] < 0][:, 2]
        self.report.note("lowest and highest foot below the ground", [round(float(feet.min()), 2), round(float(feet.max()), 2)])

    def roofs(self):
        for v, h in ((0.5, 12.08), (15, 11.47), (-15, 11.47), (29, 10.89)):
            self.report.near(f"GS2 hangar's roof at u 10, v {v}", self.down(10, v), h, 0.10)
        for u, v in ((-20, 41.7), (-36.45, 36)):
            self.report.near(f"GS2 block's rim at u {u}, v {v}", self.down(u, v), 11.33, 0.10)
        self.report.near("GS2 road canopy in the block's step, at u -6, v 40", self.down(-6, 40), 5.0, 0.10)
        for u, v, h in ((-25, 44, 9.20), (-25, 48, 8.68), (-25, 52, 8.17), (-37.0, 41.2, 9.56)):
            self.report.near(f"GS3 wing's roof at u {u}, v {v}", self.down(u, v), h, 0.10)

    # ------------------------------------------------ GS4 to GS6: door and deck
    def door(self):
        depths = (-29.59, -29.20, -28.80, -28.41, -28.02)
        rows = zip((19, 14.4, 9.9, 5.3, 0.7, -3.9, -8.5, -13.1, -17.7, -22.3), depths + depths[::-1], strict=True)
        for i, (v, u) in enumerate((*rows, (22, -HALF), (-25, -HALF))):
            at, material = self.met((-60, v, 7), (1, 0, 0))
            name = f"GS4 leaf {i + 1} at v {v}" if i < 10 else f"GS4 wall beside the door at v {v}"
            self.report.near(name, at[0], u, 0.03)
            self.is_made_of(name, material, "bronze_ribbed")
            if i < 10:
                floor, paint = self.met((at[0] - 0.2, v, 3), DOWN)
                self.report.near(f"GS5 floor before leaf {i + 1}", floor[2], 0.275, 0.025)
                self.is_made_of(f"GS5 floor before leaf {i + 1}", paint, "roof_white")
        # A ray at the middle of each leaf still meets the right depth where nine wider leaves stand: the sides tell them apart.
        sides, worst = pairwise((DOOR_V[1], *JOINTS, DOOR_V[0])), 0.0
        for (north, south), u in zip(sides, depths + depths[::-1], strict=True):
            for v in (north - 0.25, south + 0.25):
                worst = max(worst, abs(self.met((-60, v, 7), (1, 0, 0))[0][0] - u))
        self.report.at_most("GS4 leaves 0.25 m inside both their sides, farthest from the table", worst, 0.03)

    def head(self):
        """The dark band runs over all ten leaves, the eight steps between them and both jambs, under a dark head."""
        leaves, high = door_leaves(False), HEAD - HEAD_BAND / 2
        rays = [((-60, sum(leaf.v) / 2, high), (1, 0, 0)) for leaf in leaves]
        steps = [(north.v[0], (north.u + south.u) / 2, north.u - south.u) for north, south in pairwise(leaves)]
        steps += [(DOOR_V[1], (leaves[0].u - HALF) / 2, -1), (DOOR_V[0], (leaves[-1].u - HALF) / 2, 1)]
        rays += [((u, v + math.copysign(0.5, turn), high), (0, -math.copysign(1, turn), 0)) for v, u, turn in steps if abs(turn) > 0.01]
        for name, part in (("dark band under the door's head", rays), ("dark underside of the head", [((-30.2, r[0][1], 7), UP) for r in rays[:10]])):
            dark = sum(self.met(*ray)[1] == "dark_gap" for ray in part)
            self.report.near(f"GS4 {name}, places that have it", dark, 20 if part is rays else 10, 0)

    def deck(self):
        for u, v, h in ((-40, 36, 4.42), (-38.5, 48, 4.38)):
            self.report.near(f"GS6 deck at u {u}, v {v}", self.down(u, v), h, 0.10)
        self.report.at_most("GS6 nothing over the ground at u -40.5, v 48", self.down(-40.5, 48), 0)

    # ------------------------------------------------ GS7 and GS8: families and paints
    def windows(self):
        """Every pane in its place, as the box round it."""
        leaves = [(leaf.u, leaf.window[0] + LEAF_FRAME, 1.70, leaf.u, leaf.window[1] - LEAF_FRAME, 2.25) for leaf in door_leaves(False)]
        dark = self.cells("glass_dark")
        low = (dark[:, 0] > -30) & (dark[:, 0] < 0)
        self.family("GS7 low windows in the leaves", dark[low], leaves)
        road = [(HALF, v - 0.775, 5.2, HALF, v + 0.775, 7.2) for v in ROAD_WINDOWS]
        self.family("GS7 road windows", dark[dark[:, 0] > 0], road)
        self.panes(np.concatenate([dark[dark[:, 0] < -30], self.cells("glass_terminal")]))

    def panes(self, found):
        """The box round all panes inside a window is the window less its borders, and no pane lies outside every window."""
        used, road = np.zeros(len(found), bool), 0
        for name, wall, along, high, borders, count in window_places():
            start, end, sill, head = borders
            whole = box_of(wall, along, high)
            clear = box_of(wall, (along[0] + start, along[1] - end), (high[0] + sill, high[1] - head))
            inside = (found[:, :3] >= whole[:3] - 0.01).all(1) & (found[:, 3:] <= whole[3:] + 0.01).all(1)
            self.report.near(f"GS7 {name}, its panes", int(inside.sum()), count, 0)
            if inside.any():
                got = np.concatenate([found[inside, :3].min(0), found[inside, 3:].max(0)])
                self.report.at_most(f"GS7 {name}, its panes from the window less its borders", float(np.abs(got - clear).max()), 0.10)
            road += bool(inside.any()) and name.startswith("road side")
            used |= inside
        self.report.near("GS7 panes outside every window", int((~used).sum()), 0, 0)
        self.report.near("GS7 windows and door on the road side", road, 7, 0)

    def lamps(self):
        lens = self.cells("lamp_lens")
        middle = (lens[:, :3] + lens[:, 3:]) / 2
        arms = (lens[:, 3:5] - lens[:, :2]).max(1) > ARM_LENS[1] - 0.01
        far = ARM_LONG - LAMP_HEAD[1] / 2
        # Over the door the lens hangs: its middle lies 0.31 m under that of the arm.
        wanted = [(*(np.array(at) + far * np.array(out)), h - (0.31 if light == "arm" else ARM / 2)) for at, out, h, light in lamp_places()]
        sides = {"over the door": slice(0, 7), "on the south wall": slice(7, 10), "on the deck's edge": slice(10, 13)}
        for name, part in sides.items():
            side = np.array(wanted[part])
            near = np.abs(middle[:, None] - side[None]).max(2).min(1) < 1
            self.family(f"GS7 lamps on arms {name}", middle[arms & near], side)
        self.report.near("GS7 lamps on arms in all", int(arms.sum()), 13, 0)
        boxes = [(-36.625, v, 7.575) for v in (48.95, 43.9, 38.95, 33.9)] + [(-30.555, 27.7, 4.325)]
        self.family("GS7 box lamps", middle[~arms], boxes)

    def posts(self):
        size, middle = self.boxes[:, 3:] - self.boxes[:, :3], (self.boxes[:, 3:5] + self.boxes[:, :2]) / 2
        tall = (size[:, :2] < 0.62).all(1) & (self.boxes[:, 2] < -4.9)
        self.family("GS7 deck posts", middle[tall & (middle[:, 0] < -30)], (*FOOTED_POSTS, *PLAIN_POSTS), 0.02)
        self.family("posts of the road canopy", middle[tall & (middle[:, 0] > -30)], CANOPY_POSTS, 0.02)
        slim = (size[:, :2] < 0.07).all(1) & (self.boxes[:, 5] > RAIL_TOP - 0.05) & (self.boxes[:, 5] < RAIL_TOP)
        self.family("posts of the deck's rail", middle[slim], rail_places(), 0.02)

    def paints(self):
        for v, wanted in ((36, "glass_terminal"), (45, "glass_terminal"), (31.5, "block_boards"), (49.2, "wing_boards")):
            at, material = self.met((-60, v, 6.0), (1, 0, 0))
            self.report.near(f"GS8 ramp face at v {v}", at[0], WING_U, 0.10)
            self.is_made_of(f"GS8 ramp face at v {v}", material, wanted)

        for name, start, way, axis, wanted in (
            ("block's road wall at v 34", (60, 34, 8), (-1, 0, 0), 0, -4.3),
            ("block's road wall at v 40", (60, 40, 8), (-1, 0, 0), 0, -8.0),
            ("block's south wall at u -31", (-31, 5, 8), (0, 1, 0), 1, 30.45),
        ):
            at, material = self.met(start, way)
            self.report.near(f"GS8 {name}", at[axis], wanted, 0.03)
            self.is_made_of(f"GS8 {name}", material, "block_boards")

    def floating(self):
        """Shapes that no chain of touching shapes joins to one that stands in the ground."""
        trees = [BVHTree.FromPolygons(c.tolist(), np.arange(len(c)).reshape(-1, 3).tolist()) for c in self.parts]
        held = set(np.flatnonzero(self.boxes[:, 2] < -0.05).tolist())
        fresh = list(held)
        while fresh:
            i = fresh.pop()
            near = (self.boxes[:, :3] <= self.boxes[i, 3:]).all(1) & (self.boxes[:, 3:] >= self.boxes[i, :3]).all(1)
            more = [j for j in np.flatnonzero(near).tolist() if j not in held and trees[i].overlap(trees[j])]
            held.update(more)
            fresh += more
        free = [i for i in range(len(self.parts)) if i not in held]
        self.report.near("pieces that float free", len(free), 0, 0)
        if free:
            self.report.note("where they are", [self.boxes[i].round(2).tolist() for i in free[:10]])


class Lights:
    """GS9: what each part of the finished file gives off at night, beside the brief's own numbers."""

    def __init__(self, gates):
        self.gates, self.model, self.report = gates, gates.model, gates.report
        spread, pictures = [], {}
        for part in (p for m in self.model.json["meshes"] for p in m["primitives"]):
            light = self.model.materials[part["material"]].get("emissiveTexture")
            index = self.model.accessor(part["indices"]).ravel().astype(int)
            named = light and part["attributes"][f"TEXCOORD_{light.get('texCoord', 0)}"]
            spread.append(self.model.accessor(named)[index] if light else np.zeros((len(index), 2)))
            pictures[part["material"]] = light and self.model.json["textures"][light["index"]]["source"]
        self.places, self.source = np.concatenate(spread).reshape(-1, 3, 2), pictures
        self.drawn = {i: textures.to_linear(self.model.picture(i)) for i in set(pictures.values()) if i is not None}

    def read(self, triangle, weights):
        """The light of a place on a triangle, linear."""
        made = self.model.material[triangle]
        if self.source[made] is None:
            return np.zeros(3)
        picture, (u, v) = self.drawn[self.source[made]], weights @ self.places[triangle]
        high, wide = picture.shape[:2]
        return picture[min(int((1 - v) * high), high - 1), min(int(u * wide), wide - 1)] * self.model.materials[made]["emissiveFactor"]

    def at(self, start, way):
        """The light of what a ray meets, with the material and the place."""
        hit = self.gates.probe.hit(start, way)
        if hit is None:
            return np.zeros(3), None, None
        weights = np.linalg.lstsq(np.column_stack(self.model.corners[hit[2]]), hit[0], rcond=None)[0]
        return self.read(hit[2], weights), hit[1], hit[0]

    def family(self, name, rays, level, lit=None):
        """How many of a family's lights burn, and the strongest channel of the brightest and of the dimmest of them, of the brief's level."""
        found = np.array([self.at(*ray)[0].max() for ray in rays]) / level
        burning = found[found > 0.02]
        self.report.near(f"GS9 {name}, how many burn", len(burning), len(rays) if lit is None else lit, 0)
        self.report.at_most(f"GS9 {name}, brightest, of its level", float(found.max()), 1.0)
        if len(burning):
            self.report.at_least(f"GS9 {name}, dimmest, of its level", float(burning.min()), 0.66)

    def windows(self):
        ramp = lambda places, h: [((-60, v, h), (1, 0, 0)) for v in places]
        self.family("block's window wall upstairs", ramp(np.arange(8) + 32.9, 6.7), 0.50)
        self.family("wing's window wall upstairs", ramp((42.5, 43.15, 43.9, 45, 46.1, 47.2, 47.95), 6.95), 0.50)
        self.family("square window", ramp((50.6,), 6.95), 0.50)
        self.family("entrance box and glass beside it", ramp((38.55, 39.8, 40.8, 43.2, 45.1, 46.0), 2.6), 0.16)
        self.family("windows of the ground floor", ramp((32.3, 36.2), 2.6), 0.16)
        self.family("low windows in the leaves", ramp([sum(leaf.window) / 2 for leaf in door_leaves(False)], 2.1), 0.20)
        self.family("window north of the door", ramp((29.3,), 2.4), 0.10, 0)
        self.family("road windows of the hangar", [((60, v, 6), (-1, 0, 0)) for v in ROAD_WINDOWS], 0.10, 0)
        self.family("windows on the wing's outer side", [(((a + b) / 2, 75, 7.0), (0, -1, 0)) for a, b in OUTER_WINDOWS], 0.25, 2)
        self.family("windows on the block's south side", [((-34.2, 5, h), (0, 1, 0)) for h in (6.9, 2.65)], 0.25, 0)
        self.family("windows in the block's road wall", [((10, 33.1, h), (-1, 0, 0)) for h in (5.4, 1.5)], 0.25, 0)
        start, end = (np.array(p) for p in WING_ROAD)
        way, long = normalised(end - start), math.dist(start, end)
        out = np.array([way[1], -way[0], 0])
        rays = [((*(start + way * long * (i + 0.5) / 4), 6.7) + out, -out) for i in range(4)]
        self.family("windows on the wing's road side", rays, 0.25, 2)
        self.family("glass door on the road side", [((*(start + way * (long / 2 - 0.5)), 2.1) + out, -out)], 0.16)

    def lamps(self):
        lens = self.gates.cells("lamp_lens")
        lamps = [((*((c[:2] + c[3:5]) / 2), c[2] - 0.1), UP) for c in lens]
        front = (lens[:, 3] < -30.7) & (lens[:, 2] > 8)
        boxes = lens[:, 2] == lens[np.abs(lens[:, 2] - 7.575).argmin(), 2]
        for name, which, level, lit in (("lamps over the door", front, 0.80, 7), ("box lamps upstairs", boxes, 0.50, 4)):
            self.family(name, [ray for ray, wanted in zip(lamps, which, strict=True) if wanted], level, lit)
        sides = [((-60, v, DOOR_LAMP_H - 0.31), (1, 0, 0)) for v in DOOR_LAMPS]
        self.family("fronts of the lamps over the door, as the cab sees them", sides, 0.80)
        self.family("all other lamps", [ray for ray, wanted in zip(lamps, ~(front | boxes), strict=True) if wanted], 0.80, 0)

    def wash(self):
        """The light on the front, none of it on the leaves: its brightest place, the most that is left past its reach, and any light elsewhere."""
        most, past = 0.0, 0.0
        for v in np.arange(-30.3, 30.3, 0.15):
            far = min(abs(v - lamp) for lamp in DOOR_LAMPS)
            for h in np.arange(5.5, 11.2, 0.15):
                light, paint, at = self.at((-31.6, v, h), (1, 0, 0))
                if paint == "bronze_ribbed":
                    inside = at[0] < -30.4 and math.hypot(far, h - DOOR_LAMP_H) < WASH_REACH + 0.1
                    most, past = (max(most, light.max()), past) if inside else (most, max(past, light.max()))
        self.report.at_most("GS9 brightest wash", float(most), 0.20)
        self.report.at_least("GS9 brightest wash", float(most), 0.17)
        self.report.at_most("GS9 light on the front past a wash's reach", float(past), 0.002)
        ribbed = np.flatnonzero(self.model.material == self.model.material_named("bronze_ribbed"))
        middles = self.model.corners[ribbed].mean(1)
        away = ribbed[(middles[:, 0] > -30.4) | (middles[:, 0] < -31) | (middles[:, 2] < 6.4)]
        stray = max(float(self.read(t, np.full(3, 1 / 3)).max()) for t in away)
        self.report.at_most("GS9 light on ribbed walls elsewhere", stray, 0.0)

    def materials(self):
        lit = {self.model.materials[k]["name"] for k, source in self.source.items() if source is not None}
        wrong = lit ^ {"bronze_ribbed", "glass_terminal", "glass_dark", "lamp_lens"}
        self.report.near(f"GS9 materials that take light or fail to, wrongly {sorted(wrong)}", len(wrong), 0, 0)
        for made in (m for m in self.model.materials if m["name"].startswith("glass")):
            shine = made["extensions"]["KHR_materials_specular"]
            factor = shine.get("specularFactor", 1)
            self.report.near(f"GS7 {made['name']}, specularFactor", factor, 0.3, 0.001)
            self.report.near(f"GS7 {made['name']}, factor times colour", factor * max(shine["specularColorFactor"]), 3.5, 0.01)
        names = [m["name"] for m in self.model.materials]
        self.report.near("GS9 obstruction lights", names.count("obstruction_light"), 0, 0)


def measure_pictures(report, model):
    """Gate 3: two reliefs, which hold directions, and two pictures of glass, of which the one by day holds no strong colour."""
    slot = lambda made, name: made.get(name) or made["pbrMetallicRoughness"].get(name)
    used = {name: {model.json["textures"][slot(m, name)["index"]]["source"] for m in model.materials if slot(m, name)} for name in PICTURES}
    for name, count in PICTURES.items():
        report.near(f"3 pictures read as {name}", len(used[name]), count, 0)
    for i in used["baseColorTexture"]:
        colour = textures.to_linear(model.picture(i).reshape(-1, 3)) @ TO_XYZ.T / TO_XYZ.sum(1)
        x = np.where(colour > 0.008856, np.cbrt(colour), 7.787 * colour + 16 / 116)
        chroma = np.hypot(500 * (x[:, 0] - x[:, 1]), 200 * (x[:, 1] - x[:, 2])).max()
        report.at_most("3 glass by day, greatest C*", float(chroma), 15)


def measure_manifest(report, out, path):
    """Gate 4: installs into a copy of the mod folder, then every other entry again, and compares the folders."""
    here, draft = REPO / "scenery" / "KAPC", out / "draft" / "KAPC"
    shutil.copytree(here, draft, dirs_exist_ok=True)
    install(path, draft)
    text = (draft / "manifest.json").read_text(encoding="utf-8")
    before, after = json.loads((here / "manifest.json").read_text(encoding="utf-8")), json.loads(text)
    others = [m for m in before["models"] if m["id"] != ENTRY["id"]]
    report.near("4 entries of the other models lost or changed", sum(m not in after["models"] for m in others), 0, 0)
    report.near("4 entries of this model", sum(m == ENTRY for m in after["models"]), 1, 0)
    for entry in others:
        manifest.install(draft, "KAPC", draft / entry["modelFile"], entry)
    report.near("4 the manifest is the same whoever installs last", int((draft / "manifest.json").read_text(encoding="utf-8") == text), 1, 0)
    report.near("4 removes and cameraPosition kept", int(all(after[key] == before[key] for key in ("removes", "cameraPosition"))), 1, 0)
    report.near(f"4 version {after['version']}", int(after["version"] == VERSION), 1, 0)
    files = [p for p in here.iterdir() if p.name not in ("manifest.json", ENTRY["modelFile"])]
    changed = [p.name for p in files if p.read_bytes() != (draft / p.name).read_bytes()]
    report.near(f"4 other files whose bytes changed {changed}", len(changed), 0, 0)


PICTURES = {"normalTexture": 2, "baseColorTexture": 1, "emissiveTexture": 1}
TO_XYZ = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])


def measure_model(path, out):
    gates = Gates(path)
    report, lights = gates.report, Lights(gates)
    measure.standard(report, gates.model, 40_000, megabytes=2, side=512, images=5, materials=10)
    report.near("1 materials", len(gates.model.materials), 10, 0)
    report.at_most("2 vertex colours, highest", float(gates.model.colours.max()), 1)
    for check in (gates.extent, gates.roofs, gates.door, gates.head, gates.deck):
        check()
    for check in (gates.windows, gates.lamps, gates.posts, gates.paints, gates.floating):
        check()
    for check in (lights.windows, lights.lamps, lights.wash, lights.materials):
        check()
    measure_pictures(report, gates.model)
    measure_manifest(report, out.parent, path)
    measure.hidden_levels(report, gates.model, LEVELS_LEFT, spacing=0.5)
    report.write(out)
    return report


# ================================================================ stills (brief)
DAY, LOW_SUN = (views.turn_of(190, AXIS), 45), (views.turn_of(250, AXIS), 8)
CAB = (-986.7, -821.9, 15.58)
WIDE, CLOSE = (1600, 900), (1500, 1000)


def look(eye, target, view=60, size=WIDE, light=DAY, **more):
    return {"eye": eye, "target": target, "view": view, "size": size, "light": light, **more}


def solved(eye, angles, focal, size, crop, **more):
    """A camera of the brief's list: angles are yaw, pitch and roll."""
    return views.photo(eye, *angles, focal, size, crop) | {"light": DAY} | more


def field(distance, height, view, aside=0.0, **more):
    """From the airfield on bearing 242.8, square on to the door front."""
    return look((-distance, aside, height), (0, aside, 6), view, **more)


VIEWS = {
    "S1_cab_60": look(CAB, (0, 10, 5)),
    "S1_cab_15": look(CAB, (0, 10, 5), 15),
    "S1_cab_15_low": look(CAB, (0, 10, 5), 15, light=LOW_SUN),
    "S1_night_15": look(CAB, (0, 10, 5), 15, night=True, exposure=1.0),
    "S8_night": look((-75, 62, 7), (-36, 36, 4), night=True, exposure=1.0),
    "S3_night": solved(
        (-77.26, -7.97, 0.91), (25.06, 1.68, -0.49), 1268, (1920, 960), (60, 400, 1920, 860), shift=(0.0104, 0.1351), night=True, exposure=1.0
    ),
    "S2_terminal": solved((-72.94, 68.23, 0.82), (-40.22, 3.50, -0.68), 2793, (4032, 3024), (550, 950, 3500, 1850)),
    "S3_front": solved((-77.26, -7.97, 0.91), (25.06, 1.68, -0.49), 1268, (1920, 960), (60, 400, 1920, 860), shift=(0.0104, 0.1351), light=LOW_SUN),
    "S4_square": solved((-108.90, 2.68, 9.54), (-2.08, -1.58, 0.11), 1789, (1010, 697), (0, 190, 1010, 500), shift=(-0.0424, -0.0272), overcast=True),
    "S5_air": solved((627.12, 266.57, 101.81), (-152.84, 2.27, 3.66), 2164, (3840, 2160), (3200, 960, 3600, 1070), shift=(-0.3406, -0.1222)),
    "S6_taxiway": solved(
        (-351.21, -91.69, -0.66), (15.53, -4.65, 0.57), 2318, (3840, 2160), (1480, 950, 2180, 1080), shift=(0.0098, 0.0466), light=LOW_SUN, land=-2.5
    ),
    "S7_plan": {"eye": (-3, 10, 300), "yaw": 90, "pitch": -90, "flat": 110, "size": (1650, 1500), "light": DAY},
    "S8_close": look((-75, 62, 7), (-36, 36, 4), light=LOW_SUN),
    "S9_300_5": field(300, 5, 25),
    "S9_300_5_aside": field(300, 5, 25, 0.5),
    "S9_300_40": field(300, 40, 25),
    "S9_300_40_aside": field(300, 40, 25, 0.5),
    "S9_1000_40": field(1000, 40, 15),
    "S9_3000": field(3000, 40, 5, silhouette=True, overcast=True),
    "J1_lap": look((-46, 34, 12), (-36.8, 42, 9), 45, CLOSE, LOW_SUN),
    "J2_under_deck": look((-46, 26, 1.2), (-37, 33, 3.5), 60, CLOSE, LOW_SUN),
    "J3_stair": look((-47, 62, 7), (-37, 52, 3), 60, CLOSE),
    "J4_stair_side": look((-27, 64, 4), (-33.5, 53, 2.5), 60, CLOSE),
    "J16_stair_head": look((-42, 58, 7), (-37, 53, 4.2), 50, CLOSE),
    "J5_door": look((-39, 29, 5), (-30, 20, 6), 60, CLOSE, LOW_SUN),
    "J6_ridge": look((-38, -5, 15), (-30.5, 0, 12), 40, CLOSE, LOW_SUN),
    "J7_block_hangar": look((-44, 20, 16), (-32, 31, 10.5), 45, CLOSE),
    "J8_canopy": look((14, 60, 9), (-6, 47, 4), 60, CLOSE),
    "J9_entrance": look((-52, 36, 2), (-38, 41, 2.5), 60, CLOSE, LOW_SUN),
    "J10_road": look((60, 45, 22), (5, 15, 5), 70, CLOSE),
    "J11_block_roof": look((-55, 5, 32), (-20, 36, 11), 40, CLOSE),
    "J12_canopy_under": look((8, 40, 1), (-6, 48, 4), 70, CLOSE),
    "J13_door_low": look((-38, -8, 1.5), (-28.5, 0, 1.5), 60, CLOSE, LOW_SUN),
    "J14_lamp": look((-33.5, 21.5, 8.3), (-31, 19.2, 8.95), 40, CLOSE, LOW_SUN),
    "J15_south_east": look((60, -70, 14), (0, -20, 5), 60, CLOSE),
}


def render(path, out, wanted):
    views.clear_scene()
    views.load(path)
    views.settings()
    land = views.ground()
    for name in VIEWS if "all" in wanted else [v for v in VIEWS if any(v.startswith(w) for w in wanted)]:
        land.hide_render = bool(VIEWS[name].get("silhouette"))  # the outline is judged alone
        land.location.z = VIEWS[name].get("land", 0)  # the film's eye lies under the ramp's level
        views.still(out / f"{name}.png", VIEWS[name], DAY)


# ================================================================ the mod folder
ENTRY = {
    "id": "skyservice-hangar",
    "modelFile": "skyservice-hangar.glb",
    "scale": 1,
    "position": {"lat": LATITUDE, "lon": LONGITUDE, "height": 0, "rotation": AXIS},
}


def install(path, folder):
    """Puts the GLB and its entry into the airport's folder. removes and cameraPosition belong to the tower's script and are not given."""
    manifest.install(folder, "KAPC", path, ENTRY, version=VERSION)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--install", action="store_true")
    parser.add_argument("--views", default="")
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLB already in --out")
    parser.add_argument("--draft", action="store_true", help="end well though a measure fails, so that a builder sends the files back")
    parser.add_argument("--break", dest="broken", choices=("leaves", "roof", "deck", "light"), help="build it wrong on purpose, to see a gate fail")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    out = wanted.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    path = out / "skyservice-hangar.glb"
    if not wanted.no_build:
        views.clear_scene()
        glb.export([build(wanted.broken)], path)
        tidy_places(path)
        glb.slim(path, [PAINTS[key][0] for key in NO_PICTURE])
    report = measure_model(path, out / "skyservice_hangar_measures.json")
    if wanted.views:
        render(path, out, wanted.views.split(","))
    if wanted.install:
        if report.failed or wanted.broken:
            raise SystemExit("not installed: a measure failed, or this is not the whole model")
        install(path, REPO / "scenery" / "KAPC")
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


if __name__ == "__main__":
    main()
