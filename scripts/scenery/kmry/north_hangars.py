"""KMRY's four hangars on the north side: what they share, and what is each one's own.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    scripts/scenery/blender-job.ps1 scripts/scenery/kmry/north_hangars.py --out .tmp/scenery/kmry-north

    --only a,b     build, measure, render or install these hangars alone; all that HANGARS has without it
    --out DIR      where the GLBs, their measures and any stills go
    --views a,b    also render these stills, or "all"
    --no-build     measure and render the GLBs already in --out
    --install      put the GLBs and their entries into scenery/KMRY, if every measure of all of them passes
    --draft        end well though a measure fails, so that a builder sends the files back
    --break X      build it wrong on purpose, to see a gate fail (BREAKS has the names)

A is the storage building: long and low, ribbed tan, with a cream office at its east corner and a pale parapet round its east part. B is
the tall salmon box over one wide black opening, with a red roof and lower brown roofs on two sides. C is the arch: a round roof over sliding
doors under a brown hood that runs on past the hall. D is the low white gable between two piers, with a shingled office before its west side.

How it is put together: A and B are one closed shape each, made face by face with Shell, so no two walls meet end to end and nothing lies
hidden behind one. Lamps and roof plant are closed shapes of their own that end inside it. C and D have more parts at odds with each other: a
closed shape for each. A part runs on by JOIN, a centimetre, into the one it meets, so that no roof lies hidden behind a wall.

A hangar is one entry in HANGARS: its GLB, its place, its parts, its own gates and its stills. Paints, ribs, wall and roof helpers, the
gates that every GLB passes, the stills and the install are written once, above and below them.

Images, all computed: the ribs in colour and in relief for all, one office pane for A and one pane of the porch for D. The alpha of a pane's
picture says how much of the glass's reflection each spot keeps (dull_bars).

Axes: metres, Z up. u is +X; v is +Y, away from the runway, so the fronts face v negative. Height 0 is the ground at the origin.

Sources: sizes are from docs/modelling/briefs/kmry-hangars.md, "The four north hangars". P is published, L lidar, N an aerial photo, M a
film frame with a solved camera, F estimated from a photo, S chosen because no source shows it, D read in the app. "Run 4" and "run 5"
were measured for this script, in the lidar and in the frames of 22 December 2026, August 2026 and November 2025.
"""

import argparse
import math
import struct
import sys
import tempfile
import zlib
from collections.abc import Callable
from itertools import pairwise
from pathlib import Path
from typing import NamedTuple

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, measure, textures, views
from common.mesh import Solid, inset, normalised, to_object
from common.shell import DOWN, UP, Shell, block, profile, rectangle, wall

SKIRT = -5.0
FLOOR, FLOOR_FALL = 0.30, 0.05  # the floor of an opening over the drawn ground, and its fall outward (brief)
ALL = (-99, 99)  # a cell from the foot of a wall to its head
JOIN = 0.012  # how far a part of C or D runs on into the one it meets: enough to stay a closed shape of its own

# ================================================================ A, storage building
A_AXIS, A_SLOPE = 76.1, 0.0219  # bearing of +u (L); the drawn ground's climb a metre along u (D)
A_WEST, A_EAST, A_FRONT, A_BACK = -22.1, 24.6, -21.4, 18.4  # L
A_CUT = ((-14.0, 18.4), (-22.1, 12.0))  # the corner that is cut off (L)
RIDGE_V, RIDGE, FALL = -1.5, 9.46, 0.0203  # L
# Behind the ridge the roof first falls faster, and then a little slower to the same edge, 0.03 m at most under the lidar's plane. In one plane
# it lay within 0.003 of the controller's line of sight, and drew a dash through the box 17 m before it (app).
LIP, LIP_FALL = 1.2, 0.045
OFFICE_U, OFFICE_BACK, STRIP_BACK = (21.9, 27.9), -11.9, -3.5  # L; the raised roof runs on behind the office to STRIP_BACK
DECK, DECK_CLIMB = 9.20, 0.0245  # the raised roof at u 0 and its climb along u (L); the strip behind the office is within 0.02 m of it
# The parapet round the raised roof, the east side and the back from u 12.5 on (run 4: 96 lidar returns with a median of 10.23, and the
# pale band over the front slope in all three films). Its thickness is chosen: the lidar's beam is wider than the wall.
PARAPET, PARAPET_FROM, PARAPET_THICK, CAP = 10.23, 12.5, 0.25, 0.28
RISE, RISE_LONG = 0.085, 2.85  # the office's roof climbs toward its front parapet, against dashes: a metre, and over how many metres
# Every other roof climbs so far to the parapet over its last strip, so that it turns away from who looks at it. Not at the office's east
# side: there the strip would turn toward the cab.
CANT, CANT_WIDE = 0.10, 0.6
EAVE, EAVE_OUT = 0.37, 0.12  # the pale band at the eave (M), and how far it stands out (run 4: its shadow in August 2026; L)
BOXES = (((2.05, 5.9), (-21.4, -17.1), 10.80), ((1.5, 5.7), (14.2, 18.4), 10.75))  # L, M: u, v, top
BOX_CAP = 0.25  # M
PLANT = ((23.55, 24.85), (-18.2, -17.2), 10.78)  # run 4: nine lidar returns and both films
PIPE, PIPES = 0.15, (-14.55, -5.37, 3.6, 12.75)  # run 4: as much pale as 0.08 to 0.20 m of the eave's paint; M
# The green doors, from u to u and their heads (M), in groups that share one pale surround: how wide it is beside and over them (run 4).
# The first was hidden behind a small hangar in two films; the frame of November 2025 shows it.
DOORS = (
    (((-9.85, -8.85, 2.45), (-8.25, -7.25, 2.45)), 0.30, 0.35),
    (((-2.1, -1.15, 2.20),), 0.20, 0.20), (((-0.6, 1.8, 2.45),), 0.20, 0.20),
    (((5.55, 6.4, 2.45), (6.95, 9.4, 2.45), (9.95, 12.25, 2.45)), 0.30, 0.35),
)  # fmt: skip
BACK_DOORS, BACK_DOOR = (-12.0, 0.0, 12.0), 3.0  # S; the brief's first, at u -15, would hang over the cut corner
PACKS, PACK_H, PACK = (-10.3, 13.9), 6.0, (0.45, 0.28, 0.38)  # M; run 4: wide, high, out. What reads 0.9 m high in August is its shadow
PANES_U, PANES_V = (22.1, 23.45, 24.8, 26.15, 27.45), tuple(np.linspace(-20.5, -13.0, 5))  # M; S
PANES_H = ((4.20, 5.60), (7.25, 8.65))  # M
LIT = {("u", 0, 1), ("u", 1, 2), ("v", 0, 2), ("v", 1, 0)}  # which panes are lit: side, storey and number; one in four
TRIM_U = ((21.9, 22.1), (27.6, 27.9))  # the pale uprights at both ends of the office's front (run 4: December 2026 and August 2026)

# ================================================================ B, tall flat-roofed hangar
B_AXIS, B_SLOPE = 75.7, 0.0223  # L; D
# The hall, and the back of the lower parts (L). Its west wall is at -25.1 in the brief: there its corner fell 7, 4 and 6 pixels west of its
# place in three films, whose east corners fit within 3 (run 4). The lidar's last returns lie at -24.96, and it reads every edge 0.2 m wide.
B_WEST, B_EAST, B_FRONT, B_BACK, B_REAR = -24.7, 13.5, -9.5, 6.4, 12.7
HALL, HALL_FALL = 13.55, 0.0202  # L
SIDE_FRONT, SIDE_WALL, SIDE_EDGE, SIDE = -9.3, 19.7, 20.2, (9.63, 0.1262)  # L; its roof stands out 0.5 m over its east wall (run 4: M)
LOW_FRONT, LOW_WALL, LOW_EDGE, LOW = -9.0, 27.4, 27.9, (7.35, 0.1210)  # the same
REAR = (7.00, 0.2469)  # L
HAS_OPENING = True
OPENING_U, OPENING_H, ROOM_BACK, HEAD_RISE = (-24.0, 12.5), 7.80, -7.5, 0.10  # M; brief
EDGE, LOW_EDGE_BAND = 0.35, 0.15  # the brown bands at the edges of the hall's roof (M) and of the lower ones (run 4)
# Flood lamps: middle of the head. From the lidar's returns on three of them, and the films for the third (run 4).
FLOODS = ((-24.1, 9.82), (-11.67, 10.26), (0.45, 10.10), (12.9, 9.78))
FLOOD_WIDE, FLOOD_HIGH, FLOOD_OUT = 0.50, 0.34, (0.42, 0.85)  # run 4: from its shadow in August 2026
# Two more heads under the edge band near both ends, never seen lit (run 4 and the art review: all three films). From u to u; foot and head; out.
HOODS = (((10.55, 11.05), (13.02, 13.36), 0.40), ((-24.45, -24.05), (13.02, 13.36), 0.40))
VENTS = ((4.55, 13.0), (4.25, 10.65))  # M
PIER_BOX = (-24.7, -24.05, 4.95, 6.9)  # a dark field on the west pier (run 4: all three films)
# From, to, foot, head. The third is as dark as the other two in both films; whether it is glass cannot be told (art review).
SIDE_PANES = ((13.75, 14.65, 5.1, 6.9), (16.25, 18.25, 5.1, 6.9), (18.6, 19.35, 5.3, 6.95))  # M
# Run 5, in December 2026 and November 2025: two short vents between the side's windows, a low dark opening under them (November alone, over a
# fence), and a small window beside the wide door. From, to, foot, head.
SIDE_VENTS, SIDE_OPENING = ((14.95, 15.5, 6.29, 6.42), (14.95, 15.5, 6.84, 6.97)), (13.6, 16.7, 2.45)
LOW_PANE = (25.65, 26.5, 2.20, 2.95)
LOW_SLIT = (24.4, 25.55, 3.77, 3.93)  # dark, under the low roof (M, December 2026 and November 2025; art review)
WIDE_DOOR, WIDE_DOOR_H = (20.1, 25.5), 3.0  # M
REAR_DOORS, DOOR = tuple(-20.0 + 7 * k for k in range(5)), (1.0, 2.1)  # S

# ================================================================ C, the arch
C_AXIS, C_SLOPE = 76.0, 0.0213  # L; D
ARCHED = True  # False builds two straight slopes, to see a gate fail
C_ARC, C_PIECES = (0.39, -25.57, 40.53), 28  # the roof's circle: middle along u, height of its centre, radius (L, 0.013)
C_U, C_V = (-19.6, 20.2), (-14.9, 5.5)  # L
# The brown hood over the doors is a small roof that falls outward, not a level beam: 127 lidar returns climb from 9.62 at v -16.17 to 10.15
# at -14.6, and the film of November 2025 shows its sunlit top over its front (run 5). Its foot is the brief's (M).
HOOD_U, HOOD_V, HOOD_FOOT, HOOD_TOP, HOOD_CLIMB = (-25.1, 25.7), (-16.05, -14.9 + JOIN), 9.25, 9.64, 0.27
HOOD_RIDGE, HOOD_BACK = -14.6, -13.95  # over the screens it runs on behind the hall's front (L, run 5)
SOFFIT_CLIMB = 0.15  # its underside climbs inward (brief: 0.10 m), steeply enough to draw no line through its front
RIM_DEEP, RIM_OUT = 0.35, 0.10  # M
# How deep the leaves stand under the hood: its shadow is 0.5, 1.3 and 2.1 m long on them in both frames of August 2026, so there are three
# tracks, evenly spaced between the hood's edge and the hall's front (run 5; the brief had the order as an estimate).
TRACKS, LEAF = {"front": -15.75, "middle": -15.40, "back": -15.05}, 0.12
# The leaves darken softly under the hood, the farther back the more: how far down, and the tone at the hood's foot (M, both frames of August
# 2026; the look guide allows 0.60 at least, gone within 1.5 m). The app's own building shadows are off by default.
UNDER_HOOD = {"front": (0.5, 0.85), "middle": (1.1, 0.72), "back": (1.5, 0.60)}
C_LEAVES = ((-19.3, -14.2, "front"), (-9.6, -4.6, "back"), (5.2, 9.9, "back"), (9.9, 14.9, "middle"), (14.9, 19.85, "front"))  # M, August 2026
SCREENS, SCREEN_AT, SCREEN = ((-25.0, -19.4), (20.0, 25.6)), -15.90, 0.15  # M; run 5: hardly any shadow on them
C_DOORS, C_BAYS, C_ROOM = (-19.4, 20.0), ((-14.2, -9.6), (-4.6, 5.2)), -13.2  # M; brief
C_HEAD, C_SILL = 9.42, -15.95
POSTS, POST_V = ((-19.7, -19.31), (19.86, 20.3)), (-15.74, -14.93)  # dark, behind the slits between a screen and its leaf (M: dark there)
SHED_RISE, SHED_LONG = 0.20, 3.0  # the sheds' roofs climb toward the screens before them, against dashes (brief)
C_SHEDS = (  # from u to u, from v to v, height at u 0 and climb along u (L), and whether it climbs toward a screen
    ((-25.0, -19.6 + JOIN), (-14.7, 5.47), (6.15, 0.0766), True), ((20.2 - JOIN, 25.7), (-14.7, JOIN), (4.72, -0.0677), True),
    ((20.2 - JOIN, 25.73), (0.0, 5.47), (6.30, -0.0819), False), ((12.3 - JOIN, 17.1), (5.5 - JOIN, 17.7), (7.61, -0.2480), False),
)  # fmt: skip
BACK_ARC, BACK_PIECES, BACK_U, BACK_V = (0.32, -7.39, 19.34), 18, (-9.2, 9.5), (5.5 - JOIN, 20.0)  # L, 0.012
C_BLOCK = (8.9, 12.3), (6.8, 17.6), (9.24, 0.2619)  # L
BACK_DOOR_U, BACK_DOOR_H, BACK_LEAVES = (-3.7, 4.3), 6.0, 4  # S

# ================================================================ D, the gable
D_AXIS, D_SLOPE = 75.8, 0.0193  # L; D
D_U, D_V, D_RIDGE_U, D_RIDGE, D_WEST, D_EAST = (-11.2, 13.95), (-16.9, 14.5), 1.3, 9.80, 0.1527, 0.1523  # L, 0.016
TRIM, D_HEAD, D_ROOM = 0.25, 5.80, -15.1  # M; brief
D_BAYS, D_LEAVES, D_LEAF_AT = ((-9.7, 1.4), (7.1, 11.7)), ((1.3, 7.2), (11.6, 13.085)), -17.1  # M, August 2026
RAIL_U, RAIL_V, RAIL_H = (-10.1 - JOIN, 13.05 + JOIN), (-17.7, -16.9 + JOIN), (5.83, 6.22, 6.37)  # M; its top falls outward (L, run 5: 52 returns)
# The piers stand 2.5 m deep, 0.8 m before the rail, and their pale caps fall outward (run 5: 32 lidar returns, and the west face of the east
# one in August 2026). The west one steps back beside the door.
HALL_U, HALL_V = (D_U[0] + JOIN, D_U[1] - JOIN), (D_V[0] + JOIN, D_V[1] - JOIN)  # as far as the parts round the hall reach into it
PIERS = (  # the pier's outline, its cap's, and the height of the cap at v 0. Both outlines end with the two corners they share, in the hall.
    (((-13.8, -16.0), (-13.8, -18.5), (-10.95, -18.5), (-10.95, -17.75), (-10.1, -17.75), (-10.1, HALL_V[0]), (HALL_U[0], HALL_V[0]),
      (HALL_U[0], -16.0)),
     ((-13.9, -16.0), (-13.9, -18.6), (-10.0, -18.6), (-10.0, HALL_V[0]), (HALL_U[0], HALL_V[0]), (HALL_U[0], -16.0)), 9.21),
    (((13.05, HALL_V[0]), (13.05, -18.5), (15.85, -18.5), (15.85, -16.0), (HALL_U[1], -16.0), (HALL_U[1], HALL_V[0])),
     ((12.95, HALL_V[0]), (12.95, -18.6), (15.95, -18.6), (15.95, -16.0), (HALL_U[1], -16.0), (HALL_U[1], HALL_V[0])), 9.18),
)  # fmt: skip
CAP_FALL, CAP_HIGH = 0.09, 0.15  # L; M
BEHIND_PIER, PIER_RISE = -13.0, 0.20  # as far as the roofs behind the piers climb toward them, against dashes (brief)
# The outlines of those two pieces. Their free sides run along the cab's line of sight.
RISES = (((-13.79, -16.035), (-11.16, -16.035), (-11.16, -12.95)), ((13.91, -16.035), (15.84, -16.035), (18.45, -12.95), (13.91, -12.95)))
# Upright, those free sides stood as dark wedges beside the piers from the runway. A second piece leans each out by 0.15 m, down to the roof:
# the climb's high corner, the foot beside it, and the corner where the climb ends.
LEANS = (((-13.79, -16.035), (-13.94, -16.035), (-11.16, -12.95)), ((15.84, -16.035), (15.99, -16.035), (18.45, -12.95)))
# How far inside the foot of a leaning side the roof beside it ends, so that no level roof lies hidden under it, and where that edge meets the pier:
# a little aslant, or it would share a plane with the pier's back.
UNDER_LEAN, AT_PIER_BACK = 0.05, -15.97
BESIDE_FOOT = SKIRT + 0.06  # the sides' underside, in one plane neither with the piers' nor with the rises'
SIDE_W, SIDE_E = (5.26, 0.1161), (3.38, -0.0189)  # height at u 0 and climb along u (L)
# Behind the west side a small ridge runs along u, and behind the hall one runs along v; both are shingled, but for the first one's front
# slope (run 5: lidar and four years of NAIP). Place, height, and the falls on both sides.
NORTH_RIDGE, CROSS_RIDGE, BACK, D_REAR = (17.5, 4.48, 0.36, 0.41), (-9.0, 5.72, 0.31, 0.31), (11.66, 0.412), 20.6
WEST_BOX = (-21.3, -17.0 + JOIN), (7.5, 14.5), (4.53, 0.025)  # L
# From v to v, height at u 0 and climb along u (L), and how far the part stands out, so that no two outer walls that meet share a plane.
D_EAST_PARTS = (((-6.0, 2.2), (5.36, -0.0193), 0.03), ((2.2 - JOIN, 14.47), (3.31, -0.0148), 0.0))
EAST_U, EAST_FRONT = (HALL_U[1], 21.9), (-17.0, -6.0 + JOIN)  # L
# The front part's roof lay within 0.007 of the cab's line of sight, and the dash predictor drew it through the pier and the door 6 m before it.
# It falls a little toward the back now, about its middle: 0.11 m off the lidar's plane at most (run 5).
EAST_TILT, EAST_MIDDLE = 0.02, -11.5
# The office before the west side: its shingled edge is a steep little roof 0.9 m high all round, with a flat roof sunk behind it (run 5: 70
# lidar returns, and the frame at 5:14 of August 2026; the brief had one leaning face under a flat roof). Eaves west, south, east, north.
EAVES, EAVE_IN, EAVE_FOOT, SHINGLE_FOOT, CREST, RUN_UP = (-20.85, -20.40, -12.6, -1.4), 0.5, 2.38, 2.60, 3.50, 0.90
CREST_WIDE, OFFICE_DECK, DECK_FALL = 0.15, 2.97, 0.10
AT_PIER, AT_WALL, BESIDE_PIER = -18.5 + JOIN, (-17.0 + JOIN, -17.0 + JOIN), -13.8 + JOIN  # where it ends: pier, west side
# Its windows and door, solved in the same frame (run 5; the brief had a band of them as an estimate): from, to, sill, head, panes across, up.
PORCH_FRONT, PORCH_DOOR = ((-18.1, -16.2, 1.10, 2.05, 2, 2),), (-15.05, -13.9, 2.05)
PORCH_WEST = ((-19.4, -17.5, 1.20, 2.10, 2, 2), (-15.9, -14.5, 1.60, 2.10, 2, 1), (-13.8, -12.9, 1.60, 2.10, 1, 1), (-11.6, -10.5, 1.60, 2.10, 1, 1),
              (-9.9, -8.7, 1.60, 2.10, 1, 1), (-6.2, -5.0, 1.60, 2.10, 1, 1))  # fmt: skip
D_BACK_DOORS = (-4.0, 8.0)  # S

# ================================================================ paints: colour, roughness (brief, "Materials")
MATERIALS = {
    "rib_tan": ("#B8AA94", 0.60), "office_cream": ("#C3BEAE", 0.70), "edge_pale": ("#DDD8CB", 0.70), "door_green": ("#66756A", 0.70),
    "salmon": ("#CCAB8F", 0.75), "roof_red": ("#C88A77", 0.90), "roof_brown": ("#988980", 0.90), "gutter_brown": ("#8A7C70", 0.75),
    "roof_white": ("#DDDBD7", 0.92), "rail_white": ("#DAD8D0", 0.70), "dark_gap": ("#3A3C3E", 0.90),
    "glass": ("#FFFFFF", 0.15), "glass_lit": ("#FFFFFF", 0.15), "glass_plain": ("#1C2226", 0.15), "lamp_lens": ("#7A7068", 0.50),
    "panel_pale": ("#C1BFB8", 0.65), "roof_grey": ("#C1C5C4", 0.90), "beam_brown": ("#908275", 0.75),  # the last is gutter_brown at tone 1.1
    "wall_cream": ("#C4BFB2", 0.70), "shingle": ("#6D6861", 0.92), "glass_porch": ("#FFFFFF", 0.15),
}  # fmt: skip
COOL = (0.82, 0.88, 1.0)
# The last two are no light: a trace of the green and blue that these paints lack, so that the tone curve does not turn them brown at night
# (run 5). Blue alone made B violet, and (0, 0.014, 0.022) blue-green with darkening on. The app keeps it off by day.
GLOWS = {
    "lamp_lens": tuple(0.60 * c for c in COOL), "glass_lit": tuple(0.30 * c for c in COOL),
    "rib_tan": (0.0, 0.004, 0.010), "salmon": (0.0, 0.012, 0.020),
}  # fmt: skip
GLASS = {"reflection": 0.3, "tint": (5 / 0.3,) * 3}  # panes that face the open apron, as at the Del Monte terminal
GAP_SHINE = 0.3  # at 1 a dark opening measured L* 22 and blue at the old terminal
RIBBED = ("rib_tan", "salmon", "panel_pale", "wall_cream")
PANES = {"glass": (1.35, 1.40), "glass_lit": (1.35, 1.40), "glass_porch": (0.95, 0.48)}  # the pane each picture was drawn for: wide, high
IMAGED = (*RIBBED, *PANES)
# Step, how many on the tile, relief, and the colour of a rib's sides (F). At 0.005 and 0.97 they showed three to ten times stronger than in films.
RIB, RIBS, RIB_HIGH, RIB_TONE = 0.30, 16, 0.002, 0.985
RIB_IMAGE, PANE_IMAGE = (512, 64), (128, 128)
BAR, SILL, HEAD, FRAME = 0.045, "#14191C", "#2A3338", "#14191C"  # half a bar between two panes; the glass from sill to head (look guide)
BAR_SHINE = 0.1  # the share of the glass's reflection a bar keeps: with all of it, it vanishes by day (look guide, "Glass")
BAY_TONES = (0.985, 0.955, 1.0, 0.965, 0.99, 0.95)  # 1.5 L* from bay to bay at most (brief)
ROOF_TONE, WARM_TONE, PIER_TONE = 0.93, 0.965, 0.55  # A's roof (N); B's front, under its west wall; the dark field on B's pier
LAMP_TONE = 0.25  # lamp heads and arms: near black against the wall in all films (run 5)
TRIM_TONE, EAST_TONE = 0.72, 0.80  # D's gable trim (M); its grey east roof (N)

BREAKS = {"closed": {"HAS_OPENING": False}, "straight": {"ARCHED": False}, "shed": {"SHED_RISE": 0.0}}


# ================================================================ images and paints
def draw_ribs():
    """One upright rib in each 0.30 m, colour and relief, a little darker down both its sides."""
    wide, high = RIB_IMAGE
    step = wide // RIBS
    x = np.abs((np.arange(wide) + 0.5) % step - step / 2) * RIB / step  # from the middle of the nearest rib
    tone = 1 - (1 - RIB_TONE) * np.clip(1 - np.abs(x - 0.05) / 0.025, 0, 1)
    colour = textures.to_srgb(np.tile(tone[None, :, None], (high, 1, 3)))
    relief = np.tile(RIB_HIGH * np.clip((0.06 - x) / 0.03, 0, 1), (high, 1))
    return colour, textures.normal_map(relief, RIB * RIBS, RIB * RIBS)


def bars_round(pane):
    """Where half of each bar round a pane lies on its picture, 1 on a bar and 0 on the glass. pane is how wide and how high it is."""
    u, h = (np.minimum(np.arange(n) + 0.5, n - np.arange(n) - 0.5) / n for n in PANE_IMAGE)
    return np.maximum(u[None] < BAR / pane[0], h[:, None] < BAR / pane[1]).astype(float)


def draw_pane(pane):
    """One pane, lighter toward its head, with half of each bar round it."""
    wide, high = PANE_IMAGE
    fall = np.linspace(0, 1, high)[:, None, None]
    made = np.tile(textures.rgb(SILL) * (1 - fall) + textures.rgb(HEAD) * fall, (1, wide, 1))
    return textures.blend(made, 0.75 * textures.rgb(FRAME), bars_round(pane))


def png(pixels):
    """An 8-bit PNG with alpha, from rows from the top down. Nothing is multiplied by the alpha."""
    high, wide, _ = pixels.shape
    rows = np.hstack([np.zeros((high, 1), np.uint8), pixels.reshape(high, -1)])  # each row begins with its filter, none
    parts = (b"IHDR", struct.pack(">IIBBBBB", wide, high, 8, 6, 0, 0, 0)), (b"IDAT", zlib.compress(rows.tobytes(), 9)), (b"IEND", b"")
    return b"\x89PNG\r\n\x1a\n" + b"".join(
        struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data)) for kind, data in parts
    )


def dull_bars(path):
    """Takes most of the glass's reflection off the bars: the alpha of a pane's picture, which the file then names as its specularTexture too."""
    tree, blocks = glb._take_apart(path)
    model = glb.Glb(path)
    for made in (m for m in tree["materials"] if m["name"] in PANES):
        texture = made["pbrMetallicRoughness"]["baseColorTexture"]
        number = tree["textures"][texture["index"]]["source"]
        shine = 1 - (1 - BAR_SHINE) * bars_round(PANES[made["name"]])
        sheet = np.dstack([model.picture(number), shine])[::-1]  # both have their lowest row first, a PNG its highest
        block = tree["images"][number]["bufferView"]
        blocks[block] = png(np.round(sheet * 255).astype(np.uint8))
        tree["bufferViews"][block]["byteLength"] = len(blocks[block])
        made["extensions"]["KHR_materials_specular"]["specularTexture"] = dict(texture)
    glb._put_together(path, tree, blocks)


def make_materials():
    colour, relief = draw_ribs()
    ribbed = {"base": textures.image("rib_colour", colour), "normal": textures.image("rib_relief", relief, data=True)}
    pictured = lambda name, made: {"base": textures.image(name, draw_pane(PANES[made])), **GLASS}
    pane, porch = pictured("office_pane", "glass"), pictured("porch_pane", "glass_porch")
    more = {name: ribbed for name in RIBBED} | {"glass": pane, "glass_lit": pane, "glass_porch": porch, "glass_plain": GLASS}
    more["dark_gap"] = {"reflection": GAP_SHINE}
    for name, light in GLOWS.items():
        more[name] = {**more.get(name, {}), "glow": light}
    return {name: textures.material(name, tone, rough, **more.get(name, {})) for name, (tone, rough) in MATERIALS.items()}


def look(material, tone=1.0, uv=None, cuts=()):
    """A look for common.shell. tone is a number or a function of the place. Ribbed paints take their ribs from where they lie."""
    ribs = lambda p, _, axis: (p[axis] / (RIB * RIBS), p[2] / (RIB * RIBS))
    return material, tone if callable(tone) else lambda p: tone, False, uv or (ribs if material in RIBBED else lambda *_: (0.5, 0.5)), cuts


def flat(material, tone=1.0):
    """A roof's look: lit as a level face, so that a small change of slope draws no line."""
    material, shade, _, uv, cuts = look(material, tone)
    return material, shade, True, uv, cuts


def swell(material, axis, span, tone=1.0):
    """A long blank wall whose tone moves by 1.5 L* at most from bay to bay, without an edge."""
    knots = np.linspace(*span, max(3, round((span[1] - span[0]) / 8) + 1))
    tones = [tone * BAY_TONES[k % len(BAY_TONES)] for k in range(len(knots))]
    return look(material, lambda p: float(np.interp(p[axis], knots, tones)), cuts=tuple((axis, float(k)) for k in knots[1:-1]))


CREAM, PALE, GREEN, WHITE = look("office_cream"), look("edge_pale"), look("door_green"), flat("roof_white", ROOF_TONE)
BROWN, DARK, RED, LOW_ROOF = look("gutter_brown"), look("dark_gap"), flat("roof_red"), flat("roof_brown")
LAMP, BEAM, GREY, SHINGLE = look("gutter_brown", LAMP_TONE), look("beam_brown"), flat("roof_grey"), look("shingle")
PANEL, WALL_CREAM, RAIL, PALE_ROOF = look("panel_pale"), look("wall_cream"), look("rail_white"), flat("roof_white")


# ================================================================ helpers for every hangar
def banded(shell, ends, heights, out, looks):
    """An upright wall with a flush band of another paint along its head. looks are the cells, the wall's own look, the band's and how
    high it is; the band follows a sloping head."""
    (low, high), (cells, base, band, tall) = heights, looks
    under = tuple(h - tall for h in high)
    wall(shell, ends, (low, under), out, (cells, base))
    wall(shell, ends, (under, high), out, ((), band))


def lid(ring, height):
    return [(*p, height(*p)) for p in ring]


def doorway(at, wide, high, ground, what):
    """A flush door as a cell for wall(): its middle along the wall, and its head over the drawn ground."""
    return at - wide / 2, at + wide / 2, SKIRT, high + ground(at), what


def dark_room(shell, across, depth, head, ground):
    """An opening in a front that faces v negative: a dark back wall, jambs, a ceiling that climbs inward and a floor that falls outward.
    across is from u to u, depth from the front to the back wall."""
    (u0, u1), (front, back) = across, depth
    inward = lambda v: (v - front) / (back - front)
    ceiling, floor = lambda u, v: head + HEAD_RISE * inward(v), lambda u, v: ground(u) + FLOOR - FLOOR_FALL * (1 - inward(v))
    heights = lambda *ends: tuple(tuple(high(*p) for p in ends) for high in (floor, ceiling))
    far = ((u0, back), (u1, back))
    wall(shell, far, heights(*far), (0, -1, 0), ((), DARK))
    for u, way in ((u0, 1), (u1, -1)):
        ends = ((u, front), (u, back))
        wall(shell, ends, heights(*ends), (way, 0, 0), ((), DARK))
    shell.add(lid(rectangle(across, depth), ceiling), DARK, DOWN)
    shell.add(lid(rectangle(across, depth), floor), DARK, UP)
    near = ((u0, front), (u1, front))
    wall(shell, near, ((SKIRT,) * 2, heights(*near)[0]), (0, -1, 0), ((), DARK))


def flood_lamp(name, at, front, ground):
    """A flood lamp on an arm, before a front that faces v negative: a flat head whose lens looks out and a little down."""
    (u, h), (near, far), half = at, FLOOD_OUT, FLOOD_HIGH / 2
    head = [(front - far + 0.08, h - half), (front - near, h - half + 0.05), (front - near, h + half - 0.05), (front - far, h + half)]
    looks = [LAMP, LAMP, LAMP, look("lamp_lens"), LAMP]
    arm = [(front - near - 0.08, h - 0.08), (front + 0.03, h - 0.20), (front + 0.03, h - 0.08), (front - near - 0.04, h + 0.02)]
    reach = lambda wide: (u - wide / 2, u + wide / 2)
    return [
        profile(name, 0, reach(FLOOD_WIDE), head, looks, ground=ground),
        profile(f"{name} arm", 0, reach(0.10), arm, LAMP, ground=ground),
    ]


def hung_box(name, across, heights, reach, ground):
    """A closed box on a front that faces v negative. reach is the front's plane and how far the box stands out."""
    (low, high), (front, out) = heights, reach
    section = [(front - out, low), (front + 0.03, low + 0.02), (front + 0.03, high), (front - out, high - 0.03)]
    return profile(name, 0, across, section, LAMP, ground=ground)


def sides_of(ring):
    """The sides of an outline (anticlockwise from above): both ends and the rough outward direction of each."""
    return [(a, b, (b[1] - a[1], a[0] - b[0], 0)) for a, b in zip(ring, [*ring[1:], ring[0]])]


def massing(name, pieces, sides, *, ground, foot=SKIRT):
    """A closed part under flat roofs that meet in ridges and valleys. pieces are an outline, anticlockwise, its height as a function of u and v,
    and its look; two that meet share the whole edge. sides(a, b) gives the looks of the wall under an outer edge, as for banded()."""
    shell, edges = Shell(name, ground), {}
    for ring, height, paint in pieces:
        shell.add(lid(ring, height), paint, UP)
        shell.add([(*p, foot) for p in ring], sides(*ring[:2])[1], DOWN)
        edges |= {(a, b): (out, height) for a, b, out in sides_of(ring)}
    for (a, b), (out, height) in edges.items():
        if (b, a) not in edges:
            banded(shell, (a, b), ((foot,) * 2, (height(*a), height(*b))), out, sides(a, b))
    return shell.solid()


def plain(paint):
    """The same wall on every side, for massing()."""
    return lambda a, b: ((), paint, paint, 0.0)


def slope(at_0, climb, axis=0):
    """A roof's height: what it is at 0, and its climb along u or v."""
    return lambda *p: at_0 + climb * p[axis]


def slab(name, across, front, head, paint, *, thick, ground):
    """An upright leaf that runs down into the ground. Its hidden top falls away from who looks at its front."""
    section = [(front, SKIRT), (front + thick, SKIRT), (front + thick, head - 0.3 * thick), (front, head)]
    return profile(name, 0, across, section, paint, ground=ground)


def door_sill(across, reach, ground):
    """The dark floor of an opening on before the wall, out to the doors' foremost track. reach is from there to the wall."""
    (out, back), (u0, u1) = reach, across
    top = lambda u, v: ground(u) + FLOOR - FLOOR_FALL - 0.02 - FLOOR_FALL * (back - v)
    return block("floor before a door", rectangle((u0 - 0.03, u1 + 0.03), (out, back)), SKIRT + 0.03, top, DARK, ground=ground)


# ================================================================ A
def a_ground(u):
    return A_SLOPE * u


def a_roof(u, v):
    """The main roof's height, the same at both edges."""
    far, edge = abs(v - RIDGE_V), A_BACK + EAVE_OUT - RIDGE_V
    if v <= RIDGE_V:
        return RIDGE - FALL * far
    return RIDGE - LIP_FALL * min(far, LIP) - (FALL * edge - LIP_FALL * LIP) / (edge - LIP) * max(0.0, far - LIP)


def a_deck(u, v):
    """The raised roof: level across, and climbing toward the office's front parapet over its first metres."""
    return DECK + DECK_CLIMB * u + RISE * max(0.0, OFFICE_IN[1][0] + RISE_LONG - v)


OFFICE_IN = ((OFFICE_U[0], OFFICE_U[1] - PARAPET_THICK), (A_FRONT + PARAPET_THICK, OFFICE_BACK - PARAPET_THICK))  # inside its parapet
EAST_IN, BACK_IN = A_EAST - PARAPET_THICK, A_BACK - PARAPET_THICK


def panes(line, side):
    """Both storeys of office panes along a wall, as cells. A lit pane is a cell of its own inside its bars."""
    found = []
    for storey, (foot, head) in enumerate(PANES_H):
        for k, (a, b) in enumerate(pairwise(line)):
            spread = lambda p, _, axis, a=a, b=b, foot=foot, head=head: ((p[axis] - a) / (b - a), (p[2] - foot) / (head - foot))
            found.append((a, b, foot, head, look("glass", uv=spread)))
            if (side, storey, k) in LIT:
                found.append((a + BAR, b - BAR, foot + BAR, head - BAR, look("glass_lit", uv=spread)))
    return found


def a_front():
    """The cells of the front: bays, pipes, doors in their surrounds, the cream office with its trims and panes."""
    stops = [A_WEST, *PIPES, OFFICE_U[0]]
    cells = [(a, b, *ALL, look("rib_tan", BAY_TONES[k])) for k, (a, b) in enumerate(pairwise(stops))]
    cells += [(p - PIPE / 2, p + PIPE / 2, *ALL, PALE) for p in PIPES]
    for doors, beside, over in DOORS:
        cells.append((doors[0][0] - beside, doors[-1][1] + beside, SKIRT, max(d[2] for d in doors) + over, PALE))
        cells += [(a, b, SKIRT, head, GREEN) for a, b, head in doors]
    cells.append((*OFFICE_U, *ALL, CREAM))
    return cells + [(*trim, *ALL, PALE) for trim in TRIM_U] + panes(PANES_U, "u")


def a_back_doors():
    return [doorway(u, BACK_DOOR, BACK_DOOR, a_ground, GREEN) for u in BACK_DOORS]


def a_eave(shell):
    """The walls up to the pale band, the band itself and its underside. The band runs along the roof's edge, on across the office's front as a
    ledge, and ends at the office's corner and where the parapet begins at the back."""
    corners = [(A_WEST, A_FRONT), (OFFICE_U[1], A_FRONT), (A_EAST, A_BACK), *A_CUT]
    west, _, _, back, cut = inset(corners, -EAVE_OUT)
    level = a_roof(0, A_FRONT - EAVE_OUT)
    rim = [  # a corner of the wall, and the edge over it with its height
        ((PARAPET_FROM, A_BACK), (PARAPET_FROM, A_BACK + EAVE_OUT)), (A_CUT[0], back), (A_CUT[1], cut),
        *(((A_WEST, v), (A_WEST - EAVE_OUT, v)) for v in (RIDGE_V + LIP, RIDGE_V)), ((A_WEST, A_FRONT), west),
        ((OFFICE_U[1], A_FRONT), (OFFICE_U[1], A_FRONT - EAVE_OUT)),
    ]  # fmt: skip
    looks = {0: (a_back_doors(), look("rib_tan", 0.98)), len(rim) - 2: (a_front(), look("rib_tan"))}
    for k, ((a, over_a), (b, over_b)) in enumerate(pairwise(rim)):
        tops = a_roof(*over_a), a_roof(*over_b)
        feet, across = tuple(h - EAVE for h in tops), np.array([b[1] - a[1], a[0] - b[0]])
        out = (*(across * np.sign(across @ (np.add(over_a, over_b) - np.add(a, b)))), 0)
        wall(shell, (a, b), ((SKIRT,) * 2, feet), out, looks.get(k, ((), look("rib_tan"))))
        shell.add([(*over_a, feet[0]), (*over_b, feet[1]), (*b, feet[1]), (*a, feet[0])], PALE, DOWN)
        wall(shell, (over_a, over_b), (feet, tops), out, ((), PALE))
    for (a, over), out in ((rim[0], (1, 0, 0)), (rim[-1], (1, 0, 0))):
        shell.add([(*a, level - EAVE), (*over, level - EAVE), (*over, level), (*a, a_roof(*a))], PALE, out)
    return [over for _, over in rim]


def a_inside():
    """The foot of the parapet's inner face from the office's back to the end at u 12.5, the line a strip before it, and the roof under both."""
    (_, u1), (_, v1), x, y = *OFFICE_IN, EAST_IN - CANT_WIDE, BACK_IN - CANT_WIDE
    office = [((u1, v1), (u1, v1 - CANT_WIDE)), ((EAST_IN, v1), (x, v1 - CANT_WIDE))]
    hall = [*(((EAST_IN, v), (x, v)) for v in (RIDGE_V, RIDGE_V + LIP)), ((EAST_IN, BACK_IN), (x, y)), ((PARAPET_FROM, BACK_IN), (PARAPET_FROM, y))]
    step = ((EAST_IN, STRIP_BACK), (x, STRIP_BACK))
    return [(*pair, a_deck) for pair in pairwise([*office, step])] + [(*pair, a_roof) for pair in pairwise([step, *hall])]


def a_roofs(shell, edge):
    """Both slopes with holes for the boxes, the raised roof with the steps up to it, and the strips that climb to the parapet."""
    back_end, cut_back, cut_west, west_lip, west_ridge, west, east = edge
    front_box, back_box = (rectangle(*box[:2]) for box in BOXES)
    (u0, u1), (v0, v1), w = *OFFICE_IN, CANT_WIDE
    x, y, bend = EAST_IN - w, BACK_IN - w, v0 + RISE_LONG
    front = [west, east, (OFFICE_U[1], A_FRONT), (u0, A_FRONT), (u0, STRIP_BACK), (x, STRIP_BACK), (x, RIDGE_V), west_ridge]
    shell.add(lid(front, a_roof), WHITE, UP, [lid(front_box, a_roof)])
    lip = x, RIDGE_V + LIP
    shell.add(lid([west_ridge, (x, RIDGE_V), lip, west_lip], a_roof), WHITE, UP)
    back = [west_lip, lip, (x, y), (PARAPET_FROM, y), back_end, cut_back, cut_west]
    shell.add(lid(back, a_roof), WHITE, UP, [lid(back_box, a_roof)])
    shell.add(lid(rectangle((u0, u1), (v0, bend)), a_deck), WHITE, UP)
    shell.add(lid([(u0, bend), (u1, bend), (u1, v1 - w), (x, v1 - w), (x, STRIP_BACK), (u0, STRIP_BACK)], a_deck), WHITE, UP)
    for (a, near_a), (b, near_b), under in a_inside():
        shell.add([*lid([near_a, near_b], under), (*b, under(*b) + CANT), (*a, under(*a) + CANT)], WHITE, UP)
    end = PARAPET_FROM, BACK_IN
    shell.add([(PARAPET_FROM, y, a_roof(0, y)), (*end, a_roof(*end)), (*end, a_roof(*end) + CANT)], CREAM, (-1, 0, 0))
    steps = [((u0, v0), (u0, bend), 0.0, (-1, 0, 0)), ((u0, bend), (u0, STRIP_BACK), 0.0, (-1, 0, 0))]
    steps += [((u0, STRIP_BACK), (x, STRIP_BACK), 0.0, (0, 1, 0)), ((x, STRIP_BACK), (EAST_IN, STRIP_BACK), CANT, (0, 1, 0))]
    for a, b, more, out in steps:
        wall(shell, (a, b), tuple((high(*a), high(*b) + more) for high in (a_roof, a_deck)), out, ((), CREAM))


def a_parapet(shell):
    """The parapet's outer and inner faces and its top."""
    (u0, u1), (v0, v1) = OFFICE_IN
    high, foot, corner = (PARAPET,) * 2, a_roof(0, A_FRONT), (OFFICE_U[1], A_FRONT)
    for (a, _), (b, _), under in a_inside():
        feet, ways = (under(*a) + CANT, under(*b) + CANT), (0, 1) if a[0] != b[0] else (1, 0)
        out = (*(-np.array(ways)), 0)
        if under is a_deck:  # the office's roof leaves less of it than the band is high
            wall(shell, (a, b), (feet, high), out, ((), PALE))
        else:
            banded(shell, (a, b), (feet, high), out, ((), CREAM, PALE, CAP))
    wall(shell, ((u0, v0), (u1, v0)), ((a_deck(u0, v0), a_deck(u1, v0)), high), (0, 1, 0), ((), PALE))
    for a, b in pairwise((v0, v0 + RISE_LONG, v1 - CANT_WIDE, v1)):
        wall(shell, ((u1, a), (u1, b)), ((a_deck(u1, a), a_deck(u1, b) + (CANT if b == v1 else 0.0)), high), (-1, 0, 0), ((), PALE))
    for a, b in (((PARAPET_FROM, BACK_IN), (PARAPET_FROM, A_BACK)), ((u0, A_FRONT), (u0, v0))):
        banded(shell, (a, b), ((a_roof(*a), a_roof(*b)), high), (-1, 0, 0), ((), CREAM, PALE, CAP))
    low, tan, plain = (SKIRT,) * 2, swell("rib_tan", 1, (OFFICE_BACK, A_BACK)), look("rib_tan", 0.98)
    rear, inward = (OFFICE_U[1], OFFICE_BACK), (A_EAST, OFFICE_BACK)
    outer = [((u0, A_FRONT), corner, (foot,) * 2, (0, -1), CREAM), (corner, rear, low, (1, 0), CREAM)]
    outer += [(rear, inward, low, (0, 1), CREAM), (inward, (A_EAST, A_BACK), low, (1, 0), tan)]
    outer.append(((A_EAST, A_BACK), (PARAPET_FROM, A_BACK), low, (0, 1), plain))
    cells = {1: panes(PANES_V, "v"), 4: a_back_doors()}
    for k, (a, b, feet, way, paint) in enumerate(outer):
        banded(shell, (a, b), (feet, high), (*way, 0), (cells.get(k, ()), paint, PALE, CAP))
    ring = [a for a, *_ in outer] + [(PARAPET_FROM, A_BACK), (PARAPET_FROM, BACK_IN), (EAST_IN, BACK_IN), (EAST_IN, v1), (u1, v1), (u1, v0), (u0, v0)]
    shell.add([(*p, PARAPET) for p in ring], PALE, UP)


def a_boxes(shell):
    """The two boxes on the roof's edges, each with a pale band under its top."""
    for (across, along, top), paint in zip(BOXES, (look("rib_tan"), look("rib_tan", 0.98))):
        ring = rectangle(across, along)
        for a, b in zip(ring, [*ring[1:], ring[0]]):
            out = (b[1] - a[1], a[0] - b[0], 0)
            banded(shell, (a, b), ((a_roof(*a), a_roof(*b)), (top,) * 2), out, ((), paint, PALE, BOX_CAP))
        shell.add([(*p, top) for p in ring], WHITE, UP)


def build_a():
    shell = Shell("storage building", a_ground)
    edge = a_eave(shell)
    a_roofs(shell, edge)
    a_parapet(shell)
    a_boxes(shell)
    east, back = OFFICE_U[1], OFFICE_BACK
    base = [(A_WEST, A_FRONT), (east, A_FRONT), (east, back), (A_EAST, back), (A_EAST, A_BACK), *A_CUT]
    shell.add([(*p, SKIRT) for p in base], look("rib_tan"), DOWN)
    across, along, top = PLANT
    plant = block("roof plant", rectangle(across, along), DECK + 0.3, top, look("office_cream", 0.90), ground=a_ground)
    wide, high, out = PACK
    packs = [hung_box("lamp box", (u - wide / 2, u + wide / 2), (PACK_H - high / 2, PACK_H + high / 2), (A_FRONT, out), a_ground) for u in PACKS]
    return {"walls and roofs": [shell.solid()], "roof plant": [plant], "lamp boxes": packs}


# ================================================================ B
def b_ground(u):
    return B_SLOPE * u


def b_hall(u, v):
    return HALL - HALL_FALL * v


def b_side(u, v):
    return SIDE[0] - SIDE[1] * u


def b_low(u, v):
    return LOW[0] - LOW[1] * u


def b_rear(u, v):
    return REAR[0] - REAR[1] * v


def side_part(shell, across, front, roof, cells):
    """A lower part on the hall's east side: its front, its back, its east wall down to the next roof, and a roof that stands out over that
    wall. across is from u to u and the roof's edge; cells are those of its front."""
    (u0, u1, edge), tan = across, look("salmon", 0.98)
    lowest = roof(u1, front) - LOW_EDGE_BAND
    stops = sorted({u0, u1, *(b for _, b, _, head, _ in cells if head > lowest)})  # wall() drops a cell's head that is over its lowest end
    for v, way, held, line in ((front, -1, cells, stops), (B_REAR, 1, (), (u0, u1))):
        for ends in (((a, v), (b, v)) for a, b in pairwise(line)):
            banded(shell, ends, ((SKIRT,) * 2, tuple(roof(*p) for p in ends)), (0, way, 0), (held, tan, BROWN, LOW_EDGE_BAND))
        foot = roof(edge, v) - LOW_EDGE_BAND
        shell.add([(u1, v, foot), (edge, v, foot), (edge, v, roof(edge, v)), (u1, v, roof(u1, v))], BROWN, (0, way, 0))
    foot = roof(edge, 0) - LOW_EDGE_BAND
    shell.add(lid(rectangle((u0, edge), (front, B_REAR)), roof), LOW_ROOF, UP)
    shell.add([(*p, foot) for p in rectangle((u1, edge), (front, B_REAR))], BROWN, DOWN)
    ends = ((edge, front), (edge, B_REAR))
    wall(shell, ends, ((foot,) * 2, (foot + LOW_EDGE_BAND,) * 2), (1, 0, 0), ((), BROWN))
    return foot


def b_front(shell):
    vent = lambda u, h: (u - 0.25, u + 0.25, h - 0.125, h + 0.125, look("dark_gap"))
    cells = [vent(*spot) for spot in VENTS] + [(*PIER_BOX, look("gutter_brown", PIER_TONE))]
    if HAS_OPENING:
        cells.append((*OPENING_U, SKIRT - 1, OPENING_H, None))
        dark_room(shell, OPENING_U, (B_FRONT, ROOM_BACK), OPENING_H, b_ground)
    ends = ((B_WEST, B_FRONT), (B_EAST, B_FRONT))
    front = swell("salmon", 0, (B_WEST, B_EAST), WARM_TONE)
    banded(shell, ends, ((SKIRT,) * 2, (b_hall(0, B_FRONT),) * 2), (0, -1, 0), (cells, front, BROWN, EDGE))


def b_walls(shell):
    """The hall's other walls, each down to the roof before it, and the low part behind it."""
    tan, tops = look("salmon"), lambda *ends: tuple(b_hall(*p) for p in ends)
    hall = [((B_WEST, B_FRONT), (B_WEST, B_BACK), (SKIRT,) * 2, (-1, 0, 0)), ((B_EAST, B_FRONT), (B_EAST, SIDE_FRONT), (SKIRT,) * 2, (1, 0, 0))]
    hall.append(((B_EAST, SIDE_FRONT), (B_EAST, B_BACK), (b_side(B_EAST, 0),) * 2, (1, 0, 0)))
    hall.append(((B_WEST, B_BACK), (B_EAST, B_BACK), (b_rear(0, B_BACK),) * 2, (0, 1, 0)))
    for a, b, feet, out in hall:
        banded(shell, (a, b), (feet, tops(a, b)), out, ((), tan, BROWN, EDGE))
    rear = lambda *ends: tuple(b_rear(*p) for p in ends)
    west = ((B_WEST, B_BACK), (B_WEST, B_REAR))
    banded(shell, west, ((SKIRT,) * 2, rear(*west)), (-1, 0, 0), ((), tan, BROWN, LOW_EDGE_BAND))
    back = ((B_WEST, B_REAR), (B_EAST, B_REAR))
    doors = [doorway(u, *DOOR, b_ground, look("gutter_brown", 0.8)) for u in REAR_DOORS]
    looks = doors, swell("salmon", 0, (B_WEST, B_EAST), 0.98), BROWN, LOW_EDGE_BAND
    banded(shell, back, ((SKIRT,) * 2, rear(*back)), (0, 1, 0), looks)
    inner = ((B_EAST, B_BACK), (B_EAST, B_REAR))
    wall(shell, inner, (rear(*inner), (b_side(B_EAST, 0),) * 2), (-1, 0, 0), ((), tan))
    shell.add(lid(rectangle((B_WEST, B_EAST), (B_BACK, B_REAR)), b_rear), LOW_ROOF, UP)
    shell.add(lid(rectangle((B_WEST, B_EAST), (B_FRONT, B_BACK)), b_hall), RED, UP)


def build_b():
    shell = Shell("tall hangar", b_ground)
    b_front(shell)
    b_walls(shell)
    dark = [(*pane, look("glass_plain")) for pane in SIDE_PANES] + [(*vent, DARK) for vent in SIDE_VENTS]
    a, b, head = SIDE_OPENING
    dark.append((a, b, SKIRT, head + b_ground(b), DARK))
    soffit = side_part(shell, (B_EAST, SIDE_WALL, SIDE_EDGE), SIDE_FRONT, b_side, dark)
    pale = [(*WIDE_DOOR, SKIRT, WIDE_DOOR_H, RAIL), (*LOW_PANE, look("glass_plain")), (*LOW_SLIT, look("gutter_brown", PIER_TONE))]
    low = side_part(shell, (SIDE_WALL, LOW_WALL, LOW_EDGE), LOW_FRONT, b_low, pale)
    for v, feet, top in (((SIDE_FRONT, LOW_FRONT), SKIRT, soffit), ((LOW_FRONT, B_REAR), b_low(SIDE_WALL, 0), soffit)):
        wall(shell, [(SIDE_WALL, at) for at in v], ((feet,) * 2, (top,) * 2), (1, 0, 0), ((), look("salmon")))
    east = swell("salmon", 1, (LOW_FRONT, B_REAR), 0.98)
    wall(shell, [(LOW_WALL, at) for at in (LOW_FRONT, B_REAR)], ((SKIRT,) * 2, (low,) * 2), (1, 0, 0), ((), east))
    base = [(B_WEST, B_FRONT), (B_EAST, B_FRONT), (B_EAST, SIDE_FRONT), (SIDE_WALL, SIDE_FRONT), (SIDE_WALL, LOW_FRONT), (LOW_WALL, LOW_FRONT)]
    shell.add([(*p, SKIRT) for p in [*base, (LOW_WALL, B_REAR), (B_WEST, B_REAR)]], look("salmon"), DOWN)
    lamps = [solid for k, at in enumerate(FLOODS) for solid in flood_lamp(f"flood lamp {k + 1}", at, B_FRONT, b_ground)]
    hoods = [hung_box("lamp head", across, heights, (B_FRONT, out), b_ground) for across, heights, out in HOODS]
    return {"walls and roofs": [shell.solid()], "flood lamps": lamps, "fifth and sixth lamp head": hoods}


# ================================================================ C
def c_ground(u):
    return C_SLOPE * u


def arc_line(arc, across, pieces):
    """Points along a round roof, from u to u: each its place and its height."""
    middle, low, radius = arc
    first, last = (math.asin((u - middle) / radius) for u in across)
    turns = np.linspace(first, last, pieces + 1) if ARCHED else (first, 0.0, last)
    return [(float(middle + radius * math.sin(t)), float(low + radius * math.cos(t))) for t in turns]


def vault(shell, line, along):
    """A round roof along v, the two walls under its ends and its foot. The caller closes the front and the back."""
    (v0, v1), (u0, h0), (u1, h1) = along, line[0], line[-1]
    for (a, high_a), (b, high_b) in pairwise(line):
        shell.add([(a, v0, high_a), (b, v0, high_b), (b, v1, high_b), (a, v1, high_a)], GREY, UP)
    for u, h, way in ((u0, h0, -1), (u1, h1, 1)):
        wall(shell, ((u, v0), (u, v1)), ((SKIRT,) * 2, (h,) * 2), (way, 0, 0), ((), swell("panel_pale", 1, along, 0.98)))
    shell.add([(*p, SKIRT) for p in rectangle((u0, u1), along)], PANEL, DOWN)


def gable_end(shell, line, v, foot, paint):
    """The upright wall under a round roof at one of its ends, down to a foot. paint is its look and which way it faces along v."""
    what, way = paint
    shell.add([(line[0][0], v, foot), (line[-1][0], v, foot), *((u, v, h) for u, h in line[::-1])], what, (0, way, 0))


def rounded(solid, arc):
    """Shades a round roof smooth: the corners that lie on its circle look away from the circle's middle."""
    middle, low, radius = arc
    for k, (ids, material, uvs, _, shades) in enumerate(solid.triangles):
        spokes = [solid.points[i] - (middle, solid.points[i][1], low) for i in ids]
        if ARCHED and material == "roof_grey" and all(abs(np.linalg.norm(s) - radius) < 0.01 for s in spokes):
            solid.triangles[k] = (ids, material, uvs, [normalised(s) for s in spokes], shades)
    return solid


def c_hall():
    shell, line = Shell("arched hall", c_ground), arc_line(C_ARC, C_U, C_PIECES)
    vault(shell, line, C_V)
    front, back = C_V
    gable_end(shell, line, front, C_HEAD, (swell("panel_pale", 0, C_U), -1))
    gable_end(shell, line, back, SKIRT, (swell("panel_pale", 0, C_U, 0.98), 1))
    cells = [(*C_DOORS, *ALL, DARK), *((*bay, *ALL, None) for bay in c_bays())]
    wall(shell, ((C_U[0], front), (C_U[1], front)), ((SKIRT,) * 2, (C_HEAD,) * 2), (0, -1, 0), (cells, PANEL))
    for bay in c_bays():
        dark_room(shell, bay, (front, C_ROOM), C_HEAD, c_ground)
    return rounded(shell.solid(), C_ARC)


def c_bays():
    """The dark rooms of the open bays, each 0.10 m wider than what the leaves leave open."""
    return [(a - 0.10, b + 0.10) for a, b in C_BAYS]


def c_hood():
    """The brown roof over the doors, one closed shape: it leans on the hall's front, and runs on behind it over the screens."""
    shell, (front, back), (u0, u1), (hall_0, hall_1) = Shell("hood", c_ground), HOOD_V, HOOD_U, (C_U[0] + JOIN, C_U[1] - JOIN)
    top = lambda v: HOOD_TOP + HOOD_CLIMB * (v - front)
    soffit = lambda v: HOOD_FOOT + SOFFIT_CLIMB * (v - front)
    end = top(HOOD_RIDGE) - 0.09  # the top falls away behind its ridge, more steeply than the cab looks down
    level = lambda across, one, two: [(u, *p) for p, us in ((one, across), (two, across[::-1])) for u in us]
    shell.add(level(HOOD_U, (front, HOOD_FOOT), (front, HOOD_TOP)), BEAM, (0, -1, 0))
    shell.add(level(HOOD_U, (front, HOOD_TOP), (back, top(back))), BEAM, UP)
    shell.add(level(HOOD_U, (front, HOOD_FOOT), (back, soffit(back))), BEAM, DOWN)
    shell.add(level((hall_0, hall_1), (back, soffit(back)), (back, top(back))), BEAM, (0, 1, 0))
    behind = [(back, soffit(back)), (HOOD_BACK, soffit(HOOD_BACK)), (HOOD_BACK, end), (HOOD_RIDGE, top(HOOD_RIDGE)), (back, top(back))]
    for across, outer, inner, way in (((u0, hall_0), u0, hall_0, -1), ((hall_1, u1), u1, hall_1, 1)):
        for one, two, out in zip(behind[:-1], behind[1:], (DOWN, (0, 1, 0), UP, UP)):
            shell.add(level(across, one, two), BEAM, out)
        for ring in ([(front, HOOD_FOOT), behind[0], behind[-1], (front, HOOD_TOP)], behind):
            shell.add([(outer, *p) for p in ring], BEAM, (way, 0, 0))
        shell.add([(inner, *p) for p in behind], BEAM, (-way, 0, 0))
    return shell.solid()


def c_rim():
    """The brown rim of the arch, before the front, smooth along its curve. Its ends run down into the hood."""
    solid, (middle, low, radius) = Solid("rim of the arch"), C_ARC
    front, back = C_V[0] - RIM_OUT, C_V[0] + 0.035  # not in one plane with the hood's back
    turns = np.linspace(*(math.asin((u - middle) / radius) for u in (C_U[0] + 0.1, C_U[1] - 0.1)), C_PIECES + 1)
    spokes = [np.array([math.sin(t), 0.0, math.cos(t)]) for t in turns]
    at = lambda s, far, v: np.array([middle, v, low]) + far * s
    radius -= 0.025  # just under the roof's edge, so that the two never lie in one plane
    inner = radius - RIM_DEEP
    for one, two in pairwise(spokes):
        for v, way in ((front, -1), (back, 1)):
            solid.face([at(one, inner, v), at(two, inner, v), at(two, radius, v), at(one, radius, v)], "beam_brown", facing=(0, way, 0))
        for far, way in ((inner, -1), (radius, 1)):
            corners = [at(one, far, front), at(two, far, front), at(two, far, back), at(one, far, back)]
            solid.face(corners, "beam_brown", normals=[way * one, way * two, way * two, way * one], facing=way * (one + two))
    for s, way in ((spokes[0], -1), (spokes[-1], 1)):
        ring = [at(s, inner, front), at(s, radius, front), at(s, radius, back), at(s, inner, back)]
        solid.face(ring, "beam_brown", facing=(way, 0, 0))
    return solid


def under_hood(track, tone):
    """A leaf's look: its own tone, and a soft darkening from the hood's foot down."""
    deep, least = UNDER_HOOD[track]
    shade = lambda p: tone * float(np.interp(p[2], (HOOD_FOOT - deep, HOOD_FOOT), (1.0, least)))
    return look("panel_pale", shade, cuts=((2, HOOD_FOOT - deep), (2, HOOD_FOOT)))


def c_doors():
    """The leaves on their three tracks, and the fixed screens at both ends with a dark post behind each slit."""
    head = lambda v: HOOD_FOOT + SOFFIT_CLIMB * (v - HOOD_V[0]) + 0.09
    leaves = [
        slab("door leaf", (a, b), TRACKS[track], head(TRACKS[track]), under_hood(track, BAY_TONES[k]), thick=LEAF, ground=c_ground)
        for k, (a, b, track) in enumerate(C_LEAVES)
    ]
    (front, back), over = POST_V, head(POST_V[0]) + 0.10
    posts = [slab("post behind a slit", ends, front, over, DARK, thick=back - front, ground=c_ground) for ends in POSTS]
    screens = [slab("screen", ends, SCREEN_AT, head(SCREEN_AT), PANEL, thick=SCREEN, ground=c_ground) for ends in SCREENS]
    return leaves, screens + posts


def c_shed(across, along, plane, climbs):
    """A lean-to beside a hall. The first metres of its roof climb toward the screen before it, if there is one."""
    (at_0, climb), (v0, v1), under = plane, along, look("panel_pale", 0.98)
    roof = slope(at_0, climb)
    if not (climbs and SHED_RISE):
        return massing("low shed", [(rectangle(across, along), roof, GREY)], plain(under), ground=c_ground, foot=SKIRT + 0.03)
    bend = v0 + SHED_LONG
    raised = lambda u, v: roof(u, v) + SHED_RISE * (bend - v)
    pieces = [(rectangle(across, (v0, bend)), raised, GREY), (rectangle(across, (bend, v1)), roof, GREY)]
    return massing("low shed", pieces, plain(under), ground=c_ground, foot=SKIRT + 0.03)


def c_back_hall():
    """The smaller arch behind the hall, with a wide door in leaves in its far end."""
    shell, line, (front, back) = Shell("back hall", c_ground), arc_line(BACK_ARC, BACK_U, BACK_PIECES), BACK_V
    under, head = look("panel_pale", 0.98), BACK_DOOR_H + 0.5
    vault(shell, line, BACK_V)
    gable_end(shell, line, front, SKIRT, (under, -1))
    gable_end(shell, line, back, head, (under, 1))
    (a, b), wide = BACK_DOOR_U, (BACK_DOOR_U[1] - BACK_DOOR_U[0]) / BACK_LEAVES
    cells = [(a, b, SKIRT, BACK_DOOR_H, look("panel_pale", 0.55))]
    cells += [(a + wide * k + 0.06, a + wide * (k + 1) - 0.06, SKIRT, BACK_DOOR_H - 0.12, look("panel_pale", 0.88)) for k in range(BACK_LEAVES)]
    wall(shell, ((BACK_U[0], back), (BACK_U[1], back)), ((SKIRT,) * 2, (head,) * 2), (0, 1, 0), (cells, under))
    return rounded(shell.solid(), BACK_ARC)


def build_c():
    leaves, screens = c_doors()
    across, along, plane = C_BLOCK
    beside = massing("block", [(rectangle(across, along), slope(*plane), GREY)], plain(look("panel_pale", 0.98)), ground=c_ground, foot=SKIRT + 0.03)
    return {
        "hall": [c_hall()], "hood and rim": [c_hood(), c_rim()], "door leaves": leaves, "screens and posts": screens,
        "floors before the bays": [door_sill(bay, (C_SILL, C_V[0] + JOIN), c_ground) for bay in C_BAYS],
        "low sheds": [c_shed(*shed) for shed in C_SHEDS], "back hall and block": [c_back_hall(), beside],
    }  # fmt: skip


# ================================================================ D
def d_ground(u):
    return D_SLOPE * u


def d_roof(u, v):
    return D_RIDGE + (D_WEST if u < D_RIDGE_U else -D_EAST) * (u - D_RIDGE_U)


def d_hall():
    """The gabled hall with its two dark bays, a darker trim along its gable and a dark line under its eaves."""
    shell, ((u0, u1), (v0, v1)), cream = Shell("gabled hall", d_ground), (D_U, D_V), look("wall_cream", 0.98)
    trim = look("wall_cream", TRIM_TONE)
    dark = [(D_BAYS[0][0], D_LEAVES[1][1], SKIRT - 1, D_HEAD, DARK), *((*bay, SKIRT - 1, D_HEAD, None) for bay in D_BAYS)]
    for a, b in pairwise((u0, D_RIDGE_U, u1)):
        tops = d_roof(a, 0), d_roof(b, 0)
        banded(shell, ((a, v0), (b, v0)), ((SKIRT,) * 2, tops), (0, -1, 0), (dark, WALL_CREAM, trim, TRIM))
        banded(shell, ((a, v1), (b, v1)), ((SKIRT,) * 2, tops), (0, 1, 0), ((), cream, trim, TRIM))
        shell.add(lid(rectangle((a, b), D_V), d_roof), PALE_ROOF, UP)
    for u, way in ((u0, -1), (u1, 1)):
        side = swell("wall_cream", 1, D_V, 0.98)
        banded(shell, ((u, v0), (u, v1)), ((SKIRT,) * 2, (d_roof(u, 0),) * 2), (way, 0, 0), ((), side, trim, 0.12))
    for bay in D_BAYS:
        dark_room(shell, bay, (v0, D_ROOM), D_HEAD, d_ground)
    shell.add([(*p, SKIRT) for p in rectangle(D_U, D_V)], WALL_CREAM, DOWN)
    return shell.solid()


def d_front():
    """What stands before the hall: the rail over the door, its leaves, and the floors of the open bays."""
    (front, back), (foot, near, far) = RAIL_V, RAIL_H
    rail = profile("rail", 0, RAIL_U, [(front, foot), (back, foot + 0.07), (back, far), (front, near)], RAIL, ground=d_ground)
    head = foot + 0.07 * (D_LEAF_AT - front) / (back - front) + 0.09
    leaves = [slab("door leaf", ends, D_LEAF_AT, head, WALL_CREAM, thick=LEAF, ground=d_ground) for ends in D_LEAVES]
    open_bays = (D_BAYS[0][0] + 0.03, D_LEAVES[0][0]), (D_LEAVES[0][1], D_LEAVES[1][0])
    return [rail, *leaves, *(door_sill(bay, (front + 0.03, HALL_V[0]), d_ground) for bay in open_bays)]


def pier(ring, cap, high):
    """An upright block before the hall, under a pale cap that stands out a little and falls outward."""
    shell, top = Shell("pier", d_ground), slope(high, CAP_FALL, 1)
    foot = lambda *p: top(*p) - CAP_HIGH
    for a, b, out in sides_of(ring):
        wall(shell, (a, b), ((SKIRT,) * 2, (foot(*a), foot(*b))), out, ((), WALL_CREAM))
    for a, b, out in sides_of(cap):
        wall(shell, (a, b), ((foot(*a), foot(*b)), (top(*a), top(*b))), out, ((), RAIL))
    shell.add(lid([*cap[:-2], *ring[:-2][::-1]], foot), look("wall_cream", TRIM_TONE), DOWN)
    shell.add(lid(cap, top), RAIL, UP)
    shell.add([(*p, SKIRT) for p in ring], WALL_CREAM, DOWN)
    return shell.solid()


def d_east_front(u, v):
    return SIDE_E[0] + SIDE_E[1] * u - EAST_TILT * (v - EAST_MIDDLE)


def d_rises():
    """Behind each pier the roof climbs toward it, where the cab would see it through the pier edge-on. Its free side leans out to the roof,
    and runs on under it: a wall that ended level with the roof showed as dashes along that line."""
    made = []
    for ring, side, roof, paint in zip(RISES, LEANS, (slope(*SIDE_W), d_east_front), (PALE_ROOF, flat("roof_white", EAST_TONE))):
        end = ring[-1][1]
        climb = lambda u, v, roof=roof, end=end: roof(u, v) + PIER_RISE * (end - v)
        high, foot, low = side
        plane = np.linalg.solve([(*p, 1.0) for p in side], (PIER_RISE * (end - high[1]), 0.0, 0.0))
        leaning = lambda u, v, roof=roof, plane=plane: roof(u, v) + float(plane @ (u, v, 1.0))
        way = math.copysign(1, foot[0] - high[0])
        lap = [high, *((u + way * JOIN, v) for u, v in (foot, low)), low]
        pieces = [(list(ring), climb, paint), (lap[:: int(way)], leaning, paint)]
        made.append(massing("rise behind a pier", pieces, plain(WALL_CREAM), ground=d_ground, foot=SKIRT + 0.03))
    return made


def d_west():
    """The low west side: one slope up to the hall, and behind it a small ridge across, shingled at the back."""
    (ridge, high, south, north), (u0, u1), west = NORTH_RIDGE, (-17.0, HALL_U[0]), slope(*SIDE_W)
    near, far = (lambda u, v: high - south * (ridge - v)), (lambda u, v: high - north * (v - ridge))
    meet = [(u, ridge - (high - west(u, 0)) / south) for u in (u0, u1)]  # where the two front slopes meet
    round_pier = [(BESIDE_PIER, -17.0), (BESIDE_PIER, AT_PIER_BACK), (LEANS[0][1][0] + UNDER_LEAN, -16.0 - JOIN)]
    front = [(u0, -17.0), *round_pier, (u1, BEHIND_PIER - 0.05), meet[1], meet[0]]
    pieces = [(front, west, PALE_ROOF), ([meet[0], meet[1], (u1, ridge), (u0, ridge)], near, PALE_ROOF)]
    pieces.append(([(u0, ridge), (u1, ridge), (u1, D_REAR - 0.03), (u0, D_REAR - 0.03)], far, LOW_ROOF))
    return massing("west side", pieces, plain(look("wall_cream", 0.98)), ground=d_ground, foot=BESIDE_FOOT)


def d_back():
    """The shingled roof behind the hall: one slope down to the back, and a ridge across it at the west end."""
    (middle, high, west, east), (at_0, fall), (u0, u1), v0 = CROSS_RIDGE, BACK, (D_U[0] - 0.03, D_U[1] - 0.03), HALL_V[1]
    main, left, right = slope(at_0, -fall, 1), slope(high - west * middle, west), slope(high + east * middle, -east)
    near, far = ((middle + (high - main(0, v)) / east, v) for v in (v0, D_REAR))  # where the main slope meets the ridge's east side
    pieces = [([(u0, v0), (middle, v0), (middle, D_REAR), (u0, D_REAR)], left, LOW_ROOF)]
    pieces += [([(middle, v0), near, far, (middle, D_REAR)], right, LOW_ROOF), ([near, (u1, v0), (u1, D_REAR), far], main, LOW_ROOF)]
    doors = [doorway(u, *DOOR, d_ground, look("wall_cream", 0.72)) for u in D_BACK_DOORS]
    sides = lambda a, b: (doors if a[1] == b[1] == D_REAR else (), look("wall_cream", 0.98), LOW_ROOF, 0.0)
    return massing("back", pieces, sides, ground=d_ground)


def d_sides():
    """The west side and the box on it, the three parts of the east side, and the back."""
    across, along, plane = WEST_BOX
    cream, (u0, u1), (v0, v1) = plain(look("wall_cream", 0.98)), EAST_U, EAST_FRONT
    made = [d_west(), massing("west box", [(rectangle(across, along), slope(*plane), PALE_ROOF)], cream, ground=d_ground), d_back()]
    pier_u = 15.85 - JOIN
    round_pier = [(18.35, BEHIND_PIER), (LEANS[1][1][0] - UNDER_LEAN, -16.0 - JOIN), (pier_u, AT_PIER_BACK)]
    notch = [(pier_u, v0), (u1, v0), (u1, v1), (u0, v1), (u0, BEHIND_PIER), *round_pier]
    made.append(massing("east side, front", [(notch, d_east_front, flat("roof_white", EAST_TONE))], cream, ground=d_ground, foot=BESIDE_FOOT))
    for along, plane, more in D_EAST_PARTS:
        made.append(massing("east side", [(rectangle((u0, u1 + more), along), slope(*plane), PALE_ROOF)], cream, ground=d_ground))
    return made


def porch_cells(panes, axis):
    """Windows of several panes, as cells of a wall. The picture holds one pane, so it runs on over each."""
    found = []
    for a, b, foot, head, wide, high in panes:
        spread = lambda p, *_, a=a, b=b, foot=foot, head=head, wide=wide, high=high: (
            (p[axis] - a) / (b - a) * wide, (p[2] - foot) / (head - foot) * high,
        )  # fmt: skip
        found.append((a, b, foot, head, look("glass_porch", uv=spread)))
    return found


def d_office():
    """The office before the west side: walls, a white fascia, the steep shingled edge on its four free sides, and the sunk roof behind."""
    shell, (west, south, east, north), (wall_u, wall_v) = Shell("office", d_ground), EAVES, AT_WALL
    path = lambda d: [(wall_u, north - d), (west + d, north - d), (west + d, south + d), (east - d, south + d), (east - d, AT_PIER)]
    inside, ways = RUN_UP + CREST_WIDE, ((0, 1), (-1, 0), (0, -1), (1, 0))
    corner, turn = (west + inside, south + inside), (wall_u - west - inside) / (wall_v - south - inside)
    strip = lambda u, v: OFFICE_DECK - DECK_FALL * (u - corner[0])
    porch = lambda u, v: OFFICE_DECK - DECK_FALL * turn * (v - corner[1])  # both reach the inner corner at one height
    door = (*PORCH_DOOR[:2], SKIRT, PORCH_DOOR[2], look("shingle", 0.45))
    cells = {1: porch_cells(PORCH_WEST, 1), 2: [*porch_cells(PORCH_FRONT, 0), door]}
    lines = [(0.0, EAVE_FOOT), (0.0, SHINGLE_FOOT), (RUN_UP, CREST), (inside, CREST - 0.04)]
    for k, (dx, dy) in enumerate(ways):
        level = lambda d, h, k=k: [(*p, h) for p in path(d)[k : k + 2]]
        wall(shell, path(EAVE_IN)[k : k + 2], ((SKIRT,) * 2, (EAVE_FOOT,) * 2), (dx, dy, 0), (cells.get(k, ()), WALL_CREAM))
        shell.add([*level(EAVE_IN, EAVE_FOOT), *level(0.0, EAVE_FOOT)[::-1]], look("wall_cream", TRIM_TONE), DOWN)
        for (one, two), paint, up in zip(pairwise(lines), (RAIL, SHINGLE, SHINGLE), (0.0, 1.0, 9.0)):
            shell.add([*level(*one), *level(*two)[::-1]], paint, (dx, dy, up))
        deck = strip if k < 2 else porch
        ends = path(inside)[k : k + 2]
        wall(shell, ends, (tuple(deck(*p) for p in ends), (CREST - 0.04,) * 2), (-dx, -dy, 0), ((), look("wall_cream", 0.9)))
    office_inside(shell, path, inside, (strip, porch))
    return shell.solid()


def office_inside(shell, path, inside, decks):
    """The office's sunk roof, its foot, and the faces with which it ends at the pier and at the west side."""
    (wall_u, wall_v), (strip, porch), ring, foot = AT_WALL, decks, path(inside), path(EAVE_IN)
    shell.add(lid([ring[0], ring[1], ring[2], (wall_u, wall_v)], strip), PALE_ROOF, UP)
    shell.add(lid([ring[2], ring[3], ring[4], (BESIDE_PIER, AT_PIER), (BESIDE_PIER, wall_v), (wall_u, wall_v)], porch), PALE_ROOF, UP)
    shell.add([(*p, SKIRT) for p in [*foot, (BESIDE_PIER, AT_PIER), (BESIDE_PIER, wall_v), (wall_u, wall_v)]], WALL_CREAM, DOWN)
    outline = [(EAVE_IN, SKIRT), (EAVE_IN, EAVE_FOOT), (0.0, EAVE_FOOT), (0.0, SHINGLE_FOOT), (RUN_UP, CREST), (inside, CREST - 0.04)]
    for k, deck, last, out in ((0, strip, (wall_u, wall_v), (1, 0, 0)), (4, porch, (BESIDE_PIER, AT_PIER), (0, 1, 0))):
        end = [(*path(d)[k], h) for d, h in outline] + [(*ring[k], deck(*ring[k])), (*last, deck(*last)), (*last, SKIRT)]
        shell.add(end, WALL_CREAM, out)
    for a, b, out in (((BESIDE_PIER, AT_PIER), (BESIDE_PIER, wall_v), (1, 0, 0)), ((wall_u, wall_v), (BESIDE_PIER, wall_v), (0, 1, 0))):
        wall(shell, (a, b), ((SKIRT,) * 2, (porch(*a), porch(*b))), out, ((), WALL_CREAM))


def build_d():
    return {
        "hall": [d_hall()], "rail, leaves and floors": d_front(), "piers": [pier(*made) for made in PIERS], "rises behind them": d_rises(),
        "sides and back": d_sides(), "office": [d_office()],
    }  # fmt: skip


# ================================================================ the hangars
class Hangar(NamedTuple):
    """All that is one hangar's own."""

    model: str
    way: str  # the OpenStreetMap outline it takes the place of
    place: tuple  # latitude and longitude of its origin
    axis: float  # bearing of +u
    slope: float  # how far the drawn ground climbs a metre along u
    build: Callable
    gates: Callable
    images: int
    glows: tuple
    cab: tuple  # the controller's eye in its frame, with terrain flattening on and off (D)
    levels: tuple = ()  # hidden level faces left on purpose: material, and between which heights
    edge_on: tuple = ()  # upward faces left close behind a wall on purpose: paint, from u to u, from v to v
    photos: tuple = ()  # still, corner, its pixel in the frame, how far off it may be: the brief's own error and three pixels

    def entry(self):
        lat, lon = self.place
        position = {"lat": lat, "lon": lon, "height": 0, "rotation": self.axis}
        return {"id": self.model.removesuffix(".glb"), "modelFile": self.model, "scale": 1, "position": position, "replaces": [self.way]}


# ================================================================ gates (brief, "Gates")
FOCAL = {60: 1663.0, 15: 7292.0}  # pixels, for a window 1920 wide
RUN_IN, NEAR_WALL = 0.07, 3.0  # how far behind an outer wall gate 3 looks; nearer, one shape only ends inside another


class Gates:
    """The checks every one of the four has to pass, on its GLB read back from disk, and what the own checks of each are made of."""

    def __init__(self, path, hangar):
        self.hangar, self.model = hangar, glb.Glb(path)
        self.report, self.probe = measure.Report(), measure.Probe(self.model)
        self.parts = measure.shells(self.model)
        p = self.model.corners
        self.unit = normalised(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]))

    def run(self):
        measure.standard(self.report, self.model, 20_000, megabytes=1.5, side=512, images=self.hangar.images, materials=8)
        for check in (self.paint, self.shine, self.night, self.edge_on, self.photos, self.standing):
            check()
        self.hangar.gates(self)
        measure.hidden_levels(self.report, self.model, self.hangar.levels)
        return self.report

    def met(self, start, way):
        return self.probe.hit(start, way) or (np.full(3, -999.0), "nothing", None)

    def down(self, name, wanted, near=0.05):
        """Rays from above. wanted has a height for each place, or None where nothing stands."""
        for (u, v), h in wanted.items():
            point, met, _ = self.met((u, v, 40), DOWN)
            if h is None:
                self.report.near(f"{name} a ray down at {u}, {v} meets nothing", int(met == "nothing"), 1, 0)
            else:
                self.report.near(f"{name} roof at {u}, {v}, looking down: {met}", point[2], h, near)

    def ahead(self, name, wanted, near=0.05):
        """Level rays along +v, from before the front. wanted: (u, h) to the paint and the v where it is met."""
        for (u, h), (paint, v) in wanted.items():
            point, met, _ = self.met((u, -60, h), (0, 1, 0))
            self.report.near(f"{name} at u {u}, h {h} looking along +v: {met}, wanted {paint}", point[1] if met == paint else -999, v, near)

    def runs(self, height, across, paints, way=1):
        """How many stretches of some paints a level line along a front, or a back, crosses."""
        met = [self.met((u, -60 * way, height), (0, way, 0))[1] in paints for u in np.arange(*across, 0.03)]
        return sum(b and not a for a, b in pairwise([False, *met]))

    def shapes(self, material):
        """The least and greatest corner of every closed shape that shows a material."""
        shown = self.model.material == self.model.material_named(material)
        found = [self.model.corners[p["triangles"]].reshape(-1, 3) for p in self.parts if shown[p["triangles"]].any()]
        return [(q.min(0), q.max(0)) for q in found]

    def count(self, name, found, wanted):
        self.report.near(f"{name}: how many", found, wanted, 0)

    def paint(self):
        self.report.at_most("1 vertex colour, highest", float(self.model.colours.max()), 1.0)
        self.report.near("1 the skirt's foot", float(self.model.corners[..., 2].min()), SKIRT, 1e-3)
        self.report.note("2 images: ribs in colour and relief, and one pane, all computed; none has a letter", len(self.model.images))
        for made in self.model.materials:
            rough, found = MATERIALS[made["name"]][1], made["pbrMetallicRoughness"]
            right = abs(found.get("roughnessFactor", 1) - rough) < 1e-3 and found.get("metallicFactor", 1) == 0
            self.report.near(f"{made['name']}: roughness and metallic as in the brief", int(right), 1, 0)

    def shine(self):
        """The glass's reflection, read from the alpha of its picture: whole on the pane, a tenth of it on the bars."""
        for made in (m for m in self.model.materials if m["name"] in PANES):
            base = made["pbrMetallicRoughness"]["baseColorTexture"]["index"]
            named = made["extensions"]["KHR_materials_specular"].get("specularTexture", {}).get("index")
            alpha = alpha_of(self.model, self.model.json["textures"][base]["source"])
            middle, edges = alpha[alpha.shape[0] // 2], (alpha[0], alpha[-1], alpha[:, 0], alpha[:, -1])
            self.report.near(f"{made['name']}: its reflection has the picture of its colour", int(named == base), 1, 0)
            self.report.at_most(f"{made['name']}: alpha on the bars", max(float(edge.max()) for edge in edges), BAR_SHINE + 0.02)
            self.report.at_least(f"{made['name']}: alpha in the middle of the pane", float(middle[len(middle) // 2]), 0.998)

    def night(self):
        lit = {m["name"]: m["emissiveFactor"] for m in self.model.materials if any(m.get("emissiveFactor", (0, 0, 0)))}
        images = sum("emissiveTexture" in m for m in self.model.materials)
        self.report.near(f"G5 materials that glow: {sorted(lit)}", int(set(lit) == set(self.hangar.glows) and not images), 1, 0)
        off = max((float(np.abs(np.subtract(lit[name], GLOWS[name])).max()) for name in lit), default=0)
        self.report.at_most("G5 glow, farthest channel from the brief", off, 0.005)

    def behind(self, spot, eye):
        """How far behind the outermost wall between a spot and the eye it lies, seen from above, or None where it is in sight."""
        way, at, last = Vector(eye - spot).normalized(), 0.0, None
        while True:
            point, _, _, far = self.probe.tree.ray_cast(Vector(spot) + way * (at + 1e-3), way, 400.0)
            if point is None:
                return last
            at += far + 1e-3
            last = at * math.hypot(way.x, way.y)

    def hides(self, spot, unit):
        """Whether an upward face at a spot would draw a dash through the wall before it, from the cab with flattening on or off."""
        for eye in self.hangar.cab:
            deep, sight = self.behind(spot, np.array(eye)), eye - spot
            if deep is not None and RUN_IN < deep < NEAR_WALL:
                lean = math.asin(normalised(sight) @ unit)
                if 0 < lean < np.linalg.norm(sight) / (2 * FOCAL[60] * deep):
                    return True
        return False

    def edge_on(self):
        """Gate 3: upward faces hidden close behind an outer wall that the cab sees almost edge-on, and that would show as dashes."""
        p, found = self.model.corners, []
        for t in np.flatnonzero((self.unit[:, 2] > 0.5) & (p[:, :, 2].max(1) > 0.6)):
            middle = p[t].mean(0)
            spots = [a + s * (b - a) for a, b in ((p[t][i], p[t][i - 1]) for i in range(3)) for s in np.linspace(0, 1, 7)] + [middle]
            paint = self.model.materials[self.model.material[t]]["name"]
            held = [q for q in (s + 0.02 * (middle - s) + 0.002 * self.unit[t] for s in spots) if self.hides(q, self.unit[t])]
            found += [(paint, *np.round(q, 1).tolist()) for q in held]
        known = lambda f: any(f[0] == paint and u[0] <= f[1] <= u[1] and v[0] <= f[2] <= v[1] for paint, u, v in self.hangar.edge_on)
        other = sorted({f for f in found if not known(f)})
        self.report.note("3 spots left on purpose, by paint and place", sorted({f for f in found if known(f)}))
        self.report.near(f"3 spots of upward faces the cab would see as dashes: {other[:30]}", len(other), 0, 0)

    def photos(self):
        """Corners as they stand in the file, on the pixels the brief gives for them in the films."""
        points = self.model.corners.reshape(-1, 3)
        for name, corner, wanted, allowed in self.hangar.photos:
            nearest = points[np.linalg.norm(points - corner, axis=1).argmin()]
            found = pixel(VIEWS[name], nearest)
            self.report.at_most(f"photo {name}, {corner}, pixels from {wanted} (found {found.round(1).tolist()})", math.dist(found, wanted), allowed)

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


def gates_a(gates):
    gates.down("GA1", {(0, -1.5): 9.46, (0, -15): 9.19, (25, -15): 9.81, (4, -19): 10.80, (-20, 17): None})
    gates.down("GA1 parapet, run 4:", {(24.5, 5): PARAPET, (18, 18.3): PARAPET, (25, -21.3): PARAPET, (27.8, -16): PARAPET})
    pale, front = ("edge_pale",), (A_WEST, OFFICE_U[0] - 0.1)
    gates.count("GA2 downpipes", gates.runs(7.9, front, pale), 4)
    gates.count("GA2 green doors in front, one more than the brief's six (run 4)", gates.runs(1.7, front, ("door_green",)), 7)
    gates.count("GA2 green doors at the back", gates.runs(1.7, (-13.9, 24.5), ("door_green",), -1), 3)
    uvs, named = gates.model.uvs, [gates.model.materials[m]["name"] for m in gates.model.material]
    (a, b), facing = (uvs[:, k] - uvs[:, 0] for k in (1, 2)), gates.unit[:, 1] < -0.9
    whole = np.abs(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]) / 2  # a pane spreads the picture once, so its triangles add up to 1
    glazed, lit = (np.array([name in kinds for name in named]) for kinds in (("glass", "glass_lit"), ("glass_lit",)))
    gates.count("GA2 office panes in front", round(float(whole[glazed & facing].sum()), 2), 8)
    gates.count("GA2 office panes in all", round(float(whole[glazed].sum()), 2), 16)
    shown = float(whole[lit].sum() / whole[lit].sum().round()) if lit.any() else 0
    gates.report.note("night: office panes that are lit, and how much of each its bars leave", [int(np.ceil(whole[lit].sum())), round(shown, 2)])


def gates_b(gates):
    gates.down("GB1", {(-5, 0): 13.55, (17, 0): 7.48, (24, 0): 4.44, (-5, 10): 4.54})
    room, front = {(u, 4): ("dark_gap", ROOM_BACK) for u in (-20, 0, 12)}, {(u, 4): ("salmon", B_FRONT) for u in (-24.5, 13)}
    gates.ahead("GB2", {**room, **front, (0, 8.0): ("salmon", B_FRONT)})
    gates.count("GB flood lamps", len(gates.shapes("lamp_lens")), 4)
    gates.count("GB dark windows of the side", gates.runs(6.0, (B_EAST, SIDE_WALL), ("glass_plain",)), 3)
    gates.ahead("GB slit under the low roof", {(25, 3.85): ("gutter_brown", LOW_FRONT)})
    gates.count("GB lamp heads under the edge band", sum(low[2] > 12 for low, _ in gates.shapes("gutter_brown")), 2)


def alpha_of(model, number):
    """The alpha of an image in the file, as rows from the bottom up, from 0 to 1."""
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "picture.png"
        path.write_bytes(model._view(model.json["images"][number]["bufferView"]))
        loaded = bpy.data.images.load(str(path))
        (wide, high), pixels = loaded.size, np.array(loaded.pixels, "f")
        bpy.data.images.remove(loaded)
    return pixels.reshape(high, wide, 4)[:, :, 3]


def gates_c(gates):
    crown = {(0.39, -5): 14.96, (10.39, -5): 13.71, (-14.61, -5): 12.08}
    gates.down("GC1", {**crown, (0.3, 12): 11.95, (10.5, 12): 11.99, (-22, 0): 4.47, (23, -6): 3.16, (23, 3): 4.42})
    leaves = {((a + b) / 2, 5): ("panel_pale", TRACKS[track]) for a, b, track in C_LEAVES}
    screens = {((a + b) / 2, 5): ("panel_pale", SCREEN_AT) for a, b in SCREENS}
    gates.ahead("GC2", {**leaves, **screens, (-12, 5): ("dark_gap", C_ROOM), (0, 5): ("dark_gap", C_ROOM)})
    gates.count("GC3 the hood is met at h 9.5 all along, in one stretch", gates.runs(9.5, (-25, 25.6), ("beam_brown",)), 1)
    missed = sum(gates.met((u, -60, 9.5), (0, 1, 0))[1] != "beam_brown" for u in np.arange(-25, 25.6, 0.1))
    gates.count("GC3 places along it where something else is met", missed, 0)
    gates.count("GC open bays", gates.runs(5.0, (-19.2, 19.8), ("dark_gap",)), 2)
    gates.down("GC hood, run 5:", {(-22, -15): 9.92, (0, -15.5): 9.79, (23, -14.7): 10.0}, 0.08)


def gates_d(gates):
    low = {(-14, 0): 3.63, (-19, 11): 4.05, (18, -2): 5.01, (18, 8): 3.04, (5, 17): 4.66}
    gates.down("GD1", {(1.3, 0): 9.80, (-6, 0): 8.69, (8, 0): 8.78, **low})
    room = {(u, 4): ("dark_gap", D_ROOM) for u in (-5, 9)}
    gates.ahead("GD2", {**room, (-12, 4): ("wall_cream", -18.5), (14.5, 4): ("wall_cream", -18.5), (4, 4): ("wall_cream", D_LEAF_AT)})
    gates.down("GD run 5, small ridges and the office's edge:", {(-14, 17.5): 4.48, (-9, 17): 5.72, (-19.9, -10): 3.48, (-16, -19.4): 3.48}, 0.08)
    gates.count("GD windows and door in the office's front", gates.runs(1.8, (-20.2, -13.2), ("glass_porch", "shingle")), 2)


# ================================================================ stills (brief, "Stills")
def pixel(view, point):
    """Where a place falls in a film frame, in pixels from its left and its top."""
    (wide, high), yaw, pitch, roll = view["size"], *(math.radians(view[k]) for k in ("yaw", "pitch", "roll"))
    ahead = np.array([math.cos(pitch) * math.cos(yaw), math.cos(pitch) * math.sin(yaw), math.sin(pitch)])
    right = normalised(np.cross(ahead, UP))
    up = np.cross(right, ahead)
    right, up = right * math.cos(roll) + up * math.sin(roll), up * math.cos(roll) - right * math.sin(roll)
    way = np.asarray(point, float) - view["eye"]
    focal = wide / 2 / math.tan(math.radians(view["view"]) / 2)
    return np.array([wide / 2, high / 2]) + focal * np.array([way @ right, -(way @ up)]) / (way @ ahead)


NOON, WEST_SUN, LENS = (A_AXIS - 190, 32), (A_AXIS - 225, 28), {"exposure": -0.7}


def film(eye, turn, focal, crop, light):
    return {**views.photo(eye, *turn, focal, (1920, 1080), crop), "light": light, **LENS}


def near(eye, target, view=60, **more):
    return {"eye": eye, "target": target, "view": view, "size": (1600, 1000), "light": NOON, **LENS, **more}


VIEWS = {  # the first letter is the hangar's
    "a_n2": film((16.19, -528.90, 11.60), (91.96, -1.69, -0.04), 4635, (740, 380, 1260, 540), WEST_SUN),
    "a_n3": film((16.68, -527.67, 11.80), (93.72, -1.93, -0.22), 8080, (830, 260, 1700, 480), NOON),
    "a_n8": near((0, -60, 3), (0, -21, 5)),
    "a_night": near((14, -60, 3), (14, -21, 5), night=True, exposure=1.5),
    "a_office": near((36, -45, 13), (24, -18, 8), 50),
    "a_air": near((-45, -60, 45), (2, 0, 4), 50),
    "a_back": near((45, 50, 28), (4, 0, 5), 55),
    "a_doors": near((6, -34, 2.5), (3, -21, 2), 70),
    "b_n2": film((-58.54, -524.31, 11.60), (91.56, -1.69, -0.04), 4635, (1370, 360, 1890, 540), WEST_SUN),
    "b_n4": film((-43.70, -529.04, 11.59), (81.66, -2.79, 1.22), 6090, (270, 170, 790, 420), NOON),
    "b_n7": film((-34.37, -529.30, 11.79), (84.17, -3.17, 1.05), 6890, (370, 100, 1140, 380), WEST_SUN),
    "b_n8": near((20, -60, 3), (0, -9, 6)),
    "b_night": near((20, -60, 3), (0, -9, 6), night=True, exposure=1.5),
    "b_side": near((38, -35, 9), (20, -4, 5), 50),
    "b_lamp": near((-15, -20, 10), (-11.7, -9.6, 10), 30),
    "b_back": near((45, 50, 30), (0, 0, 5), 55),
    "b_vents": near((17, -30, 5), (19, -9, 4.5), 40),
    "c_n4": film((-103.50, -536.33, 11.79), (81.96, -2.79, 1.22), 6090, (1080, 170, 1640, 420), NOON),
    "c_n5": film((-103.19, -536.05, 12.25), (74.90, -0.54, -0.30), 8026, (20, 400, 830, 680), NOON),
    "c_n7": film((-94.17, -536.55, 11.99), (84.47, -3.17, 1.05), 6890, (1180, 90, 1900, 340), WEST_SUN),
    "c_n8": near((5, -85, 4), (0, -15, 6)),
    "c_leaves": near((-2, -28, 3), (6, -15, 6), 65),
    "c_end": near((44, -34, 14), (22, -12, 6), 50),
    "c_air": near((-45, -60, 40), (0, 0, 5), 55),
    "c_back": near((-35, 60, 32), (2, 5, 5), 55),
    "d_n5": film((-160.84, -531.89, 12.45), (74.70, -0.54, -0.30), 8026, (850, 480, 1500, 680), NOON),
    "d_n6": film((-163.52, -528.99, 12.07), (70.16, -1.46, 1.32), 8107, (350, 340, 950, 500), NOON),
    "d_n4": film((-161.14, -532.17, 11.99), (81.76, -2.79, 1.22), 6090, (1640, 270, 1920, 430), NOON),
    "d_n8": near((-15, -55, 3), (0, -17, 5)),
    "d_office": near((-34, -34, 7), (-16, -17, 3), 50),
    "d_piers": near((-2, -34, 3), (2, -17, 5), 75),
    "d_air": near((-50, -55, 38), (0, 0, 4), 50),
    "d_back": near((-40, 55, 30), (0, 5, 4), 50),
    "d_east": near((50, -45, 28), (6, -2, 4), 50),
}


def render(path, letter, wanted):
    """Stills of one hangar on the ground the app draws under it."""
    views.clear_scene()
    views.load(path)
    views.ground().rotation_euler = (0, -math.atan(HANGARS[letter].slope), 0)
    views.settings(wanted.samples)
    names = wanted.views.split(",")
    for name, view in VIEWS.items():
        if name[0] == letter and ("all" in names or any(name.startswith(n) for n in names)):
            views.still(path.parent / f"{name}.png", view, NOON)


# ================================================================ all together
HANGARS = {
    "a": Hangar(
        "north-hangar-a.glb", "way/151681748", (36.5920667, -121.8518844), A_AXIS, A_SLOPE, build_a, gates_a, images=3,
        glows=("glass_lit", "rib_tan"),
        cab=((-231.8, -467.9, 19.39), (-231.8, -467.9, 35.17)),
        levels=(("roof_white", 9.75, 10.2),),  # the office's roof behind its front and east parapets, pale behind pale
        # The roof beside and behind its two boxes, where a dash could only lie along the foot of the box, beside roof that is in sight; and
        # four strips that would show through paint as pale: behind the raised roof, at the end of its climb, behind the plant on it and
        # behind the ridge.
        edge_on=(("roof_white", (1.3, 8.0), (-21.6, -16.0)), ("roof_white", (1.3, 8.0), (14.0, 18.6)), ("roof_white", (21.9, 24.4), (-3.6, 0.0)),
                 ("roof_white", (22.5, 25.5), (-18.4, -16.0)), ("roof_white", (-22.3, 24.4), (-0.31, 0.5))),
        photos=(("a_n2", (-22.1, -21.4, 9.05), (767, 427), 5), ("a_n2", (27.9, -21.4, 10.23), (1227, 416), 6),
                ("a_n3", (-22.1, -21.4, 9.05), (866, 311), 4), ("a_n3", (27.9, -21.4, 10.23), (1666, 294), 5)),
    ),
    "b": Hangar(
        "north-hangar-b.glb", "way/151681734", (36.5921837, -121.8511024), B_AXIS, B_SLOPE, build_b, gates_b, images=2, glows=("lamp_lens", "salmon"),
        cab=((-306.1, -461.6, 17.83), (-306.1, -461.6, 35.40)),
        photos=(("b_n2", (-24.7, -9.5, 13.74), (1395, 386), 11), ("b_n2", (13.5, -9.5, 13.74), (1736, 384), 4),
                ("b_n2", (27.9, -9.0, 3.97), (1866, 472), 5), ("b_n4", (-24.7, -9.5, 13.74), (299, 204), 8),
                ("b_n4", (13.5, -9.5, 13.74), (748, 215), 5), ("b_n7", (-24.7, -9.5, 13.74), (393, 122), 8),
                ("b_n7", (13.5, -9.5, 13.74), (897, 133), 6)),
    ),
    "c": Hangar(
        "north-hangar-c.glb", "way/151681713", (36.5923817, -121.8504434), C_AXIS, C_SLOPE, build_c, gates_c, images=2, glows=(),
        cab=((-366.3, -470.3, 16.49), (-366.3, -470.3, 35.70)),
        # The rim's ends where they run into the hood, brown in brown; and two corners of roof beside a corner that hides them: at the west end
        # of the arch, and where the west shed's rise ends. The dash predictor draws none of them.
        edge_on=(("beam_brown", (-19.6, -18.7), (-15.1, -14.8)), ("beam_brown", (19.6, 20.2), (-15.1, -14.8)),
                 ("roof_grey", (-19.4, -18.9), (-15.0, -14.8)), ("roof_grey", (-24.4, -23.8), (-11.7, -11.4))),
        photos=(("c_n4", (25.7, -14.6, 10.03), (1591, 277), 8), ("c_n5", (-25.1, -14.6, 10.03), (35, 507), 6),
                ("c_n5", (25.7, -14.6, 10.03), (788, 501), 8), ("c_n7", (-25.1, -14.6, 10.03), (1210, 189), 6),
                ("c_n7", (25.7, -14.6, 10.03), (1863, 203), 6)),
    ),
    "d": Hangar(
        "north-hangar-d.glb", "way/151681730", (36.5924717, -121.8498284), D_AXIS, D_SLOPE, build_d, gates_d, images=3, glows=(),
        cab=((-423.7, -465.2, 15.33), (-423.7, -465.2, 36.03)),
        # Corners of roof right behind the corner of what hides them, pale in pale or brown in brown: the rail beside the west pier, the east
        # pier's cap beside the gable, the back beside the hall, the west side behind the office's end and behind the box, its edge under the
        # rise, the east side beside its pier, and the office's crest at its two ends. The dash predictor draws none of them.
        edge_on=(("rail_white", (-10.2, -9.6), (-17.8, -16.8)), ("rail_white", (13.9, 15.0), (-16.9, -15.8)),
                 ("roof_brown", (-11.3, -10.5), (14.4, 15.0)), ("roof_white", (-17.1, -16.8), (-1.7, -1.0)),
                 ("roof_white", (-17.1, -15.8), (8.5, 9.2)), ("roof_white", (-13.9, -11.1), (-16.1, -12.9)),
                 ("roof_white", (15.8, 17.4), (-17.1, -16.0)), ("shingle", (-20.0, -19.7), (-2.5, -2.2)),
                 ("shingle", (-13.7, -13.4), (-19.6, -18.4))),
        photos=(("d_n5", (1.3, 14.5, 9.8), (1133, 500), 5), ("d_n5", (1.3, -16.9, 9.8), (1265, 504), 5), ("d_n4", (1.3, 14.5, 9.8), (1858, 286), 5),
                ("d_n6", (-11.2, 14.5, 7.89), (373, 380), 6), ("d_n6", (15.95, -18.6, 7.5), (895, 399), 6)),
    ),
}  # fmt: skip


def make(letter, path):
    """Builds one hangar and writes its GLB."""
    views.clear_scene()
    parts = HANGARS[letter].build()
    for name, solids in parts.items():
        print(f"TRIANGLES {letter}, {name}: {sum(len(s.triangles) for s in solids)}")
    made = to_object(path.stem.replace("-", "_"), [s for solids in parts.values() for s in solids], make_materials())
    glb.export([made], path)
    glb.slim(path, [name for name in MATERIALS if name not in IMAGED])
    dull_bars(path)


def arguments():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--only", default=",".join(HANGARS), help="these hangars alone, by letter")
    parser.add_argument("--install", action="store_true", help="put the GLBs and their entries into scenery/KMRY, if every measure passes")
    parser.add_argument("--views", default="")
    parser.add_argument("--samples", type=int, default=48)
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLBs already in --out")
    parser.add_argument("--draft", action="store_true", help="end well though a measure fails, so that a builder sends the files back")
    parser.add_argument("--break", dest="broken", choices=BREAKS, help="build it wrong on purpose, to see a gate fail")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    wanted.only = wanted.only.split(",")
    unknown = set(wanted.only) - set(HANGARS)
    if unknown:
        parser.error(f"--only: no hangar {', '.join(sorted(unknown))} in this script; it has {', '.join(HANGARS)}")
    return wanted


def main():
    wanted, failed = arguments(), []
    globals().update(BREAKS.get(wanted.broken, {}))
    out = wanted.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    for letter in wanted.only:
        hangar = HANGARS[letter]
        path = out / hangar.model
        if not wanted.no_build:
            make(letter, path)
        report = Gates(path, hangar).run()
        report.write(out / f"{path.stem.replace('-', '_')}_measures.json")
        failed += [f"{letter}: {r['measure']}" for r in report.failed]
        if wanted.views:
            render(path, letter, wanted)
    if wanted.install:
        if failed or wanted.broken:
            raise SystemExit("not installed: a measure failed, or it was built wrong on purpose")
        for letter in wanted.only:
            manifest.install(REPO / "scenery" / "KMRY", "KMRY", out / HANGARS[letter].model, HANGARS[letter].entry())
    if failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(failed))


main()
