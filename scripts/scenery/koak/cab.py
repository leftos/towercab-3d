"""Builds KOAK's tower cab from what cab_cut.py left of DN's: tower cab by DN, cut, repainted and fitted into the measured tower.

Run it through scripts/scenery/blender-job.ps1, after cab_cut.py has written cab-cut.npz and cab-photos.npz to the same --out. A second run with
--no-build --install puts the measured GLB into scenery/KOAK, after tower.py has put the tower there. The numbers
are the brief's, docs/modelling/briefs/koak-cab.md: D is measured on DN's file, T is our tower's, C is chosen there.
Cab coordinates are metres, Z up from the carpet, with the origin on the tower's axis and +X on compass bearing 19.2.
"""

import argparse
import hashlib
import json
import math
import re
import sys
import tempfile
from itertools import pairwise, permutations
from pathlib import Path

import bmesh
import bpy
import numpy as np

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
from common import glb, manifest, measure, textures, views
from common.mesh import Solid, normalised, pillar, tube
from mathutils.bvhtree import BVHTree
from mathutils.geometry import tessellate_polygon

# ================================================================ place
AXIS = 19.2  # bearing of +X (T: our posts; D: DN's posts agree within 0.7 degrees)
EYE = 1.76  # ruled, 68.5 m above the ground
CARPET_HEIGHT = 66.74  # above the tower's ground (D, and the published floor)
TOWER_AXIS = 39.9  # bearing of the tower model's own +X (T)
SIDES = 12
SIDE_BEARING = 4.0  # of the middle of side 0; the corners stand on bearing 19.2 and every 30 degrees on

# ================================================================ our tower round it (T)
GLASS_FOOT, GLASS_LEAN = (0.81, 4.40), 0.36  # height and half width at the sill, and how fast the glass leans out
WALL_A, GLASS_CLEAR, GLASS_HEAD = 4.39, 0.01, 3.32
TOP = 3.55  # nothing of the cab is higher (brief, gate 9)

# ================================================================ the new sill (brief, "Refitting")
SILL_Z, SILL_A, SILL_BEVEL = (0.79, 0.83), (4.00, 4.39), 0.005
KITCHEN, KITCHEN_TOP, KITCHEN_A = (198.0, 273.3), 0.96, 4.43  # from the screen beside the kitchen to the stair's parapet (D)
CEILING, CEILING_A = 3.50, 4.96
STRIP_FOOT, STRIP_A = 3.32, 5.28  # the closing strip falls outward to here

# ================================================================ holes in DN's room (D)
RIM = ((3.1577, 1.6466), (2.2313, 2.6533), (0.340, 0.3788))  # the desk rim's missing front, just under the edge of its top: two ends, foot and head
STEP = ((-0.6203, 0.8920), (-0.1023, 0.7420), (0.669, 0.807))  # the centre desk's step, white behind a gap, 1 mm before it: the same
# Devices that hang in the air in DN's room get a thin stand: its place, foot (the desk) and head, inside the device.
STAND, STAND_SIDES, DESK = 0.012, 8, 0.375
STANDS = (
    (2.716, -2.262, DESK, 0.835),  # clock, bearing 59
    (-3.164, -1.950, DESK, 0.83),  # wind display, bearing 168
    (-2.975, -2.176, DESK, 0.835),  # amplifier, bearing 165
)
# The round plate in the floor that lay level with the carpet, where the two flicker, goes up by this much.
OUTLET, OUTLET_UP = ((0.413, -0.172, -0.01), (0.482, -0.103, 0.01)), 0.002
# Devices that hang less than 0.10 m over something are lowered onto it: the box that holds one, and how far.
LOWERED = (
    ((2.972, -2.219, 0.609), (3.290, -1.903, 0.806), 0.0635),  # speaker, bearing 52, onto the amplifier
    ((-2.173, -3.294, 0.605), (-1.829, -2.966, 0.817), 0.0738),  # speaker, bearing 141, onto the amplifier
    ((3.564, 0.193, 0.434), (3.848, 0.520, 0.654), 0.0555),  # speaker, bearing 13, onto the desk
    ((1.128, -3.551, 0.797), (1.343, -3.336, 0.894), 0.0915),  # clock, bearing 90, onto the raised table
    ((-2.363, -2.857, 0.924), (-2.199, -2.693, 0.973), 0.0636),  # clock, bearing 149, onto the monitor
    ((-3.803, -0.285, 0.666), (-3.594, -0.082, 0.749), 0.0923),  # clock, bearing 197, onto the amplifier
    ((-3.695, -0.334, 0.398), (-3.426, -0.112, 0.653), 0.0190),  # that amplifier, onto the desk
    ((3.500, 0.526, 0.382), (3.681, 0.706, 0.600), 0.0030),  # amplifier, bearing 9, onto the desk
    ((-3.706, 0.217, 0.953), (-3.540, 0.438, 1.162), 0.0102),  # phone, onto the kitchen counter
    ((0.375, 0.416, 0.821), (0.596, 0.582, 1.030), 0.0107),  # phone, onto the centre desk
)
BOX_GRAIN = 0.0015  # metres by which such boxes are rounded
# The clock on bearing 16 stood before monitor_016_info, where a live picture may come. It lies on the amplifier beside it now and looks the same
# way (C): the box that holds it, its middle, that of the amplifier, the turn anticlockwise and the way down.
CLOCK_BOX, CLOCK_FROM, CLOCK_TO = ((3.4532, 0.1185, 0.8265), (3.6730, 0.3375, 0.8876)), (3.5630, 0.2280), (3.5950, 0.6170)
CLOCK_TURN, CLOCK_DOWN = -37.2, 0.2295
# The poles of DN's arms end in the air: from the desk up into them. Then blocks under what hung freely: middle, half sizes, foot and head (C).
POLES = (
    (2.219, -3.367, 0.42),
    (-1.8605, -3.595, 0.47),
    (0.721, -3.769, 0.63),
    (-3.966, -0.532, 0.47),
    (-1.527, -3.748, 0.75),
    (-3.824, -1.220, 0.75),
)
SPEAKER_BLOCK = ((1.625, -3.390), (0.050, 0.030), (0.560, 0.645))  # between the amplifier and the speaker on bearing 83, which bears a monitor
VOICE_FOOT, VOICE_ON_FEET = (0.060, 0.030), (0, 1)  # half sizes, and which of the small screens' voice panels hang on nothing
MONITORS_ON_FEET = {"monitor_016_info": (-0.040, -0.180), "monitor_150_info": (-0.040, -0.195)}  # and where the foot ends inside each: forward, up
JOINT, PEG, CRUMB = 0.002, 0.012, 7  # metres: parts closer than this touch; how thick a peg between two that do not is; triangles of a lost scrap
SINK_HOLE, SINK_Z = ((-1.640, 3.040), (-1.751, 2.669), (-2.113, 2.779), (-2.001, 3.149)), 0.942  # in the counter; the last side is its back
SINK_UNDER, SINK_BEYOND = (0.012, 0.012, 0.012, 0.050), 0.050  # how far a plate reaches in under the sink's edge and out under the counter (C)
CRACK = ((1.080, 0.180, 0.8065), (1.105, 0.180, 0.8065), (1.150, 0.390, 0.8065), (1.130, 0.390, 0.8065))  # in the centre desk
# The cut end of the parapet beside the kitchen: the way it runs, where it is cut, where it ends, how far its sides lie to the left, its heights.
PARAPET_WAY, PARAPET_CUT, PARAPET_END, PARAPET_SIDES, PARAPET_Z = (0.2683, 0.9633, 0.0), 3.29, 3.545, (2.030, 2.157), (0.81, 0.943)

# ================================================================ the chairs: middle of the foot ring, and its turn from the master (D)
CHAIR_MASTER, CHAIR_CUT = (2.6244, -0.9253), 1  # and its number in the cut
SEAT_TOP, CUSHION = 0.71, "#000000"  # the seat lies under this height; the back's cushion is DN's black
# Metres an edge may lie inside the curve it stands for: seat, cushion and foot ring (C).
ROUND_SEAT, ROUND_BACK, ROUND_RING = 0.0015, 0.0013, 0.0010
CHAIR_FACES = 34.0  # the bearing the master's sitter faces
POST_R, POST_Z = 0.056, (0.10, 0.585)  # what of DN's chair is its post, which has eight sides
POST = (  # height and radius (D)
    (0.100, 0.0378),
    (0.190, 0.0378),
    (0.194, 0.0450),
    (0.364, 0.0450),
    (0.368, 0.0378),
    (0.466, 0.0378),
    (0.470, 0.0310),
    (0.585, 0.0310),
)
POST_SIDES = 16
CHAIRS = (
    (2.6287, 0.6868, 30.0),
    (2.6244, -0.9253, 0.0),
    (1.9969, -1.9493, -30.0),
    (0.7608, -2.7997, -60.0),
    (-0.7816, -2.4451, -90.286),
    (-2.7195, -0.7324, -159.2),
    (0.6500, 1.8712, -90.0),
)
FOOT_RING_BOX = (0.511, 0.511, 0.022, 0.233)  # its length, breadth and height, and the height of its middle
CARPET_GRID = 0.25  # metres, for the shading in the corners (C)
# For the same shading the long edges of desks, shelves and consoles are halved until none is longer than this. Metres: how long, up to which height,
# how far out (C).
LONG_EDGE, LONG_TOP, LONG_R = 0.50, 0.80, 3.6

# ================================================================ triangles (brief): budget of each group, and what it is cut to
BUDGET = {
    "chairs": 52_500,
    "wall desks": 36_000,
    "radar keyboards": 4_200,
    "office monitors": 2_700,
    "flight data keyboard": 900,
    "keyboards and mice": 2_000,
    "phones": 4_000,
    "centre panels": 900,
    "centre screens": 1_400,
    "sink": 3_000,
    "coffee machine": 4_000,
    "microwave": 1_500,
    "bins": 2_600,
    "extinguisher": 900,
    "binders": 600,
    "louvres": 2_400,
    "air grille": 600,
    "room": 6_700,
    "lamps": 4_320,
    "ceiling": 500,
    "sill": 400,
    "monitors": 28,
}
RESERVE = {"chairs": 12_900}  # spent on the outline of seat and back, then on the foot ring and the post
MOST_TRIANGLES, MOST_BYTES = 145_000, 8_500_000
MOST_MATERIALS, MOST_IMAGES, MOST_PIXELS = 22, 12, 1024
CUT_TO = {  # each one thing
    "chairs": 7_300,  # seat and back count with the number they had before they were rounded
    "sink": 3_000,
    "coffee machine": 4_000,
    "phones": 2_000,
    "extinguisher": 900,
    "bins": 2_600,
    "louvres": 2_400,
    "air grille": 600,
    "keyboards and mice": 2_000,
}
REBUILT = ("lamps", "office monitors", "flight data keyboard", "radar keyboards", "centre panels")  # never taken from DN's
# DN's handles hang 8 mm before their panels: metres one is long, that one is moved at most, and that it goes in.
HANDLE_LONG, HANDLE_REACH, HANDLE_IN = 0.06, 0.05, 0.0005
HARD_EDGE = 38.0  # degrees
GRAIN = 1e-4  # metres: corners of one paint closer than this are one
SLIVER = 1.5e-9  # square metres

# ================================================================ paint
MATERIALS = {  # base colour and roughness (brief)
    "cab_plain": ("#FFFFFF", 0.80),
    "cab_metal": ("#FFFFFF", 0.45),
    "carpet": ("#FFFFFF", 0.95),
    "laminate": ("#FFFFFF", 0.70),
    "wood": ("#FFFFFF", 0.60),
    "ceiling": ("#FFFFFF", 0.95),
    "pictures": ("#FFFFFF", 0.60),
    "screens": ("#14191C", 0.80),
}
MONITOR_MATERIAL = ("#14191C", 0.80)
WHITE, DARK, METAL, SCREEN, SINK, POT = "#E4E5E3", "#2A2C2E", "#9A9C9E", "#14191C", "#B4B6B7", "#2A3338"
FOOT_RING = ("#E1E1E1", "#F6FCFC")  # DN's two paints of a chair's foot ring
SILL_PAINT, CONSOLE, CEILING_PAINT = "#5A5D60", "#6A6C6E", "#434547"
# The stair's walls and its parapet beside the kitchen, white in DN's room too but too light in the app: all of the room's white beyond this Y (D).
STAIR_PAINT, STAIR_FROM = "#BBBCBA", 1.55
BLACK, ORANGE, BROWN = "#232426", "#C8622A", "#5C4636"
PLAIN = {  # DN's own plain paints by the hex his file stores (brief)
    "#686868": CONSOLE,
    "#838383": "#838486",
    "#FBFBFB": WHITE,
    "#FFFFFF": WHITE,
    "#000000": BLACK,
    "#0000FF": "#2F4F86",
    "#FBF0DA": "#CFC6B2",
}
CHROMA_MOST, LIGHT_LEAST, LIGHT_MOST = 40.0, 25.0, 85.0  # what any other of his paints is held to (brief)
PICTURES = (  # first and last number of his pictures, and what stands for them: material and paint (brief, "Pictures")
    (2, 6, "cab_metal", METAL),
    (95, 95, "cab_plain", DARK),
    (96, 96, "carpet", WHITE),
    (97, 97, "cab_plain", "#9EA3A6"),
    (100, 116, "cab_plain", ORANGE),
    (117, 117, "laminate", WHITE),
    (123, 123, "cab_plain", CONSOLE),  # the keys of this picture are built: KEY_BAR
    (124, 124, "cab_plain", SCREEN),
    (274, 274, "cab_plain", "#D9DAD8"),
    (278, 279, "cab_plain", SCREEN),
    (383, 383, "cab_plain", SCREEN),
    (385, 385, "cab_plain", BLACK),
    (386, 386, "cab_plain", SCREEN),
    (387, 389, "cab_plain", WHITE),
    (390, 394, "cab_metal", METAL),
    (395, 400, "cab_plain", ORANGE),
    (401, 401, "cab_plain", CONSOLE),
    (403, 405, "cab_plain", SCREEN),
    (407, 416, "cab_plain", BROWN),
    (418, 418, "cab_plain", SCREEN),
    (794, 794, "cab_plain", SCREEN),
    (795, 795, "wood", WHITE),
)
TILES = {"carpet": (1.0, 1.0), "laminate": (0.5, 0.5), "wood": (0.15, 0.6), "ceiling": (0.61, 0.61)}  # metres a picture covers, across and along
PICTURED = (*TILES, "pictures")  # their colour is their picture's, so their vertex colour holds the shading alone

# ================================================================ soft shading in the corners (brief)
# Metres; the darkest, where nothing is open; rays from each corner (C). The range is spread over all of it: cut off at 0.60 it would leave half
# of the corners alike, since a wall's foot already sees the floor with half of its rays, and bins and shelves would look closed.
SHADE_REACH, SHADE_LEAST, SHADE_RAYS = 0.60, 0.60, 64
# Metres a ray starts over its face, and how far from the corner towards the middle of the face: part of the way, at most so far. A large face
# whose corners all stand in a crease would else be dark all over (C).
SHADE_LIFT, SHADE_INWARD = 0.002, (0.25, 0.15)

# ================================================================ the monitors (brief, "Monitors"; D to 0.1 mm)
# Middle; wide and high; the bearing it faces and how far it leans back, degrees.
MONITORS = {
    "monitor_016_info": ((3.7685, 0.2140, 0.9590), (0.4065, 0.3242), (175.2, -0.4)),
    "monitor_037_radar": ((3.6305, -1.1397, 0.9723), (0.3981, 0.3329), (216.7, 15.0)),
    "monitor_079_radar": ((1.8766, -3.1725, 1.0211), (0.4320, 0.3240), (225.5, 3.5)),
    "monitor_093_clearance": ((0.9850, -3.4061, 0.9114), (0.3267, 0.2620), (264.0, -1.0)),
    "monitor_103_info": ((0.4083, -3.7033, 0.9215), (0.4205, 0.3420), (275.5, 16.2)),
    "monitor_112_flow": ((-0.1816, -3.7221, 0.9484), (0.3307, 0.2768), (299.2, 0.0)),
    "monitor_123_radar": ((-0.9255, -3.7935, 0.9661), (0.3981, 0.3329), (346.6, 15.0)),
    "monitor_150_info": ((-2.4168, -2.7804, 0.6594), (0.4127, 0.3320), (290.0, 14.1)),
    "monitor_183_radar": ((-3.6068, -1.0524, 0.9719), (0.3981, 0.3329), (6.7, 15.0)),
    "monitor_259_lights": ((-0.5815, 1.0129, 0.9485), (0.3166, 0.2250), (214.8, 0.0)),
    "monitor_265_desk": ((-0.3012, 0.6806, 0.9809), (0.3307, 0.2768), (157.9, 0.0)),
    "monitor_287_radar": ((-0.0390, 0.9991, 1.0155), (0.4320, 0.3240), (306.1, 0.6)),
    "monitor_317_desk": ((0.4268, 0.8116, 1.1173), (0.3307, 0.2768), (289.2, 0.0)),
    "monitor_356_radar": ((3.5504, 1.5567, 0.9713), (0.3981, 0.3329), (186.9, 15.0)),
}
BEFORE = 0.001  # metres every screen stands before what is behind it
DEEP_RADARS = ("monitor_037_radar", "monitor_123_radar", "monitor_183_radar", "monitor_356_radar")
OFFICE = ("monitor_112_flow", "monitor_265_desk", "monitor_317_desk")
LIVE_FIRST = "monitor_016_info"  # nothing stands before it as seen from the eye
ON_AN_ARM = "monitor_112_flow"  # the other two stand on a foot
# The small screens that share a material: place in its sheet; middle; wide and high; faces, leans back, rolls to the left, degrees (D).
SMALL_SCREENS = (
    ("voice", (3.6825, 1.1414, 0.8603), (0.1901, 0.1458), (184.6, 19.1, 0.0)),
    ("voice", (3.5387, -1.5658, 0.8613), (0.1901, 0.1458), (214.4, 19.1, 0.0)),
    ("voice", (2.1975, -3.1186, 0.8083), (0.1901, 0.1458), (244.4, 19.1, 0.0)),
    ("voice", (0.8263, -3.5430, 1.0241), (0.1901, 0.1458), (274.4, 19.1, 0.0)),
    ("voice", (-1.6522, -3.4577, 0.8614), (0.1901, 0.1458), (306.0, 19.1, 0.0)),
    ("voice", (-3.7403, -0.6375, 0.8609), (0.1901, 0.1458), (4.4, 19.1, 0.0)),
    ("voice", (0.8316, 0.4842, 0.9720), (0.1901, 0.1458), (306.0, 19.1, 0.0)),
    ("wind", (2.8596, -2.3351, 0.4587), (0.1566, 0.1138), (289.2, 7.1, 0.0)),
    ("wind", (-3.1640, -1.9477, 0.8913), (0.1566, 0.1138), (289.2, 7.1, 0.0)),
    ("clock", (3.5212, 0.6152, 0.6385), (0.0914, 0.0291), (191.1, 6.2, -1.5)),  # DN's stood at 3.5053, 0.1819, 0.8680 and looked to 153.9
    ("clock", (2.6496, -2.2362, 0.8663), (0.0914, 0.0291), (213.8, 17.0, -7.9)),
    ("clock", (1.1828, -3.3968, 0.8747), (0.0914, 0.0291), (233.4, 20.4, -0.6)),
    ("clock", (-2.2670, -2.7019, 0.9538), (0.0914, 0.0291), (292.7, 1.8, -1.8)),
    ("clock", (-3.6310, -0.1645, 0.7313), (0.0914, 0.0291), (356.5, 15.9, -2.6)),
)
VOICE_PANEL = ((-0.1525, -0.1025, -0.1370), (0.1465, -0.0040, 0.1330))  # the inside of a voice panel's housing about its screen: right, forward, up

# ================================================================ the keys under the three information monitors (D), flat squares on a bar
KEY_BAR, KEY_PAINT = 123, "#8F9498"  # the number of the picture DN laid on the whole bar
BAR_KEYS, BAR_KEY, BAR_STEP = 9, 0.018, 0.0246  # how many, metres a side, and from one middle to the next
INFO_MONITORS = tuple(name for name in MONITORS if name.endswith("_info"))
KEY_ROOM = ((-0.125, 0.015, -0.220), (0.125, 0.027, -0.150))  # about the middle of such a monitor: right, forward, up

# ================================================================ microwave (D), as it looks to its bearing: right, forward and up of the axis
MICROWAVE, MICROWAVE_BODY = 34.2, ((0.978, -3.6636, 0.943), (1.576, -3.3552, 1.2728))
MICROWAVE_FACES = (  # left, foot, right, head, how far forward, paint: dark panel, window, display
    (0.994, 1.001, 1.560, 1.215, -3.3542, "#696969"),
    (1.058, 1.038, 1.408, 1.163, -3.3532, "#8E8E8E"),
    (1.497, 1.174, 1.555, 1.200, -3.3532, "#8E8E8E"),
)
# Of DN's only the metal that reaches farther forward than this stays, handle and knob. Their open feet end so far forward, inside the body (C).
MICROWAVE_KEPT, MICROWAVE_FEET = -3.3540, -3.3557
MICROWAVE_HOLDS = (((1.42, -3.36, 0.94), (1.47, -3.30, 1.28)), ((1.505, -3.36, 1.11), (1.547, -3.30, 1.155)))  # what handle and knob lie in
DASH_LONG, DASH_THIN = 0.10, 0.002  # metres: from the eye a triangle longer and thinner than this breaks into dashes

# ================================================================ where each picture lies (C): left, top, wide, high in pixels of its sheet
PICTURE_SHEET, SCREEN_SHEET = 1024, 512
PLACES = {
    "radar keys": (6, 6, 768, 384),
    "radar panel": (6, 402, 768, 192),
    "generator": (786, 6, 232, 217),
    "lights": (6, 606, 512, 393),
    "computer keys": (530, 606, 488, 148),
    "landing": (530, 766, 360, 240),
    "voice": (6, 6, 330, 253),
    "wind": (6, 271, 220, 160),
    "clock": (348, 6, 158, 50),
    "digits": (348, 68, 158, 73),
    "printer": (348, 153, 158, 63),
}
ON_SCREENS = ("voice", "wind", "clock", "digits", "printer")

# ================================================================ office monitor (D), about the middle of its screen: right, forward, up
OFFICE_OUTER, OFFICE_INNER, OFFICE_BEVEL = (0.181, 0.154), (0.1654, 0.1384), 0.002
OFFICE_DEPTHS = (-0.0113, 0.0060, 0.0)  # back of the frame, its front, and the panel the picture stands before
HUMP, HUMP_BACK = (0.1066, 0.0758), -0.0265
VENTS, VENT_HIGH, VENT_ACROSS = (-0.070, -0.035, 0.0, 0.035, 0.070), 0.010, (0.124, 0.168)  # dark strips on each side
NECK_WIDE, NECK_MOUNT = 0.0362, ((-0.024, -0.0435, -0.100), (0.024, -0.0260, -0.030))
NECK = (  # seen from its side: forward and up
    (-0.0425, -0.0365),
    (-0.0425, -0.1709),
    (-0.0442, -0.1765),
    (-0.0478, -0.1820),
    (-0.0530, -0.1862),
    (-0.0591, -0.1886),
    (-0.0657, -0.1891),
    (-0.0218, -0.3030),
    (-0.0340, -0.3030),
    (-0.0764, -0.1931),
    (-0.0778, -0.1860),
    (-0.0790, -0.1759),
    (-0.0792, -0.0492),
    (-0.0782, -0.0393),
    (-0.0754, -0.0299),
    (-0.0680, -0.0147),
    (-0.0468, -0.0253),
)
FOOT_Z = (-0.3110, -0.3022)
FOOT = (  # seen from above: right and forward
    (0.1831, -0.0104),
    (0.1458, 0.0387),
    (0.1423, 0.0360),
    (0.0735, -0.0163),
    (0.0659, -0.0192),
    (0.0565, -0.0167),
    (0.0440, -0.0110),
    (0.0320, -0.0094),
    (0.0201, -0.0110),
    (0.0076, -0.0166),
    (-0.0002, -0.0191),
    (-0.0095, -0.0161),
    (-0.0768, 0.0355),
    (-0.0815, 0.0391),
    (-0.1190, -0.0099),
    (-0.1143, -0.0134),
    (-0.0314, -0.0770),
    (-0.0223, -0.0860),
    (-0.0158, -0.0970),
    (-0.0126, -0.1065),
    (0.0022, -0.1087),
    (0.0170, -0.1100),
    (0.0318, -0.1104),
    (0.0467, -0.1100),
    (0.0615, -0.1088),
    (0.0763, -0.1067),
    (0.0795, -0.0971),
    (0.0861, -0.0862),
    (0.0952, -0.0772),
)
ARM_PLATE = ((-0.0262, -0.117), (-0.0262, 0.052), (-0.0400, 0.064), (-0.0560, 0.060), (-0.0690, 0.040), (-0.0690, -0.110), (-0.0620, -0.117))
ARM_BAR, ARM_BAR_Z, ARM_BAR_R = ((0.147, -0.148), (-0.083, -0.146)), (-0.112, -0.075), 0.021  # its two round ends, seen from above
ARM_JOINT = ((-0.024, -0.150, -0.085), (0.024, -0.060, -0.048))
POLE, POLE_R, POLE_Z = (0.147, -0.148), 0.019, (-0.5740, 0.195)
CLAMP_R, CLAMP_Z = 0.028, (-0.135, -0.085)

# ================================================================ the deep radar monitors (D), about the middle of the screen
RADAR_OUTER, RADAR_INNER, RADAR_BEVEL = (-0.2515, -0.241, 0.2515, 0.211), (-0.199, -0.1665, 0.199, 0.1665), 0.003
RADAR_DEPTHS = (-0.103, 0.005, 0.0)
RADAR_UNIT = ((-0.235, -0.160, -0.240), (-0.0735, -0.103, 0.122))  # the box on its back
RADAR_FANS = (((-0.060, -0.130, -0.170), (0.060, -0.103, -0.050)), ((0.068, -0.130, -0.170), (0.188, -0.103, -0.050)))
RADAR_SLITS = ((0.135, 0.160, 0.185), 0.012, 0.215)  # heights of the dark slits over the fans, how high and half how wide each is (C)
RADAR_KNOB = (0.150, -0.205)
RADAR_ROOM = ((-0.254, -0.163, -0.247), (0.254, 0.030, 0.217))  # what of DN's goes for it
RADAR_FOOT, RADAR_FOOT_HEAD = (0.090, 0.035), (-0.055, -0.225)  # half sizes of the block it stands on, and where that ends inside it (C)

# ================================================================ keyboards (D), about the middle: right, towards the person, up
RADAR_KEYBOARDS = (  # the middle of the key plate's foot, and the bearing it is read from
    ((3.3545, 1.2184, 0.7315), 186.7),
    ((3.2924, -1.3360, 0.7324), 216.5),
    ((-3.4121, -0.7133, 0.7320), 6.5),
    ((-0.2001, 1.2397, 0.8033), 305.4),
)
TRAY, TRAY_WALL, TRAY_FLOOR = ((-0.2622, -0.1246, -0.004), (0.1417, 0.1343, 0.022)), 0.0032, 0.0033
BALL_PLATE, BALL_PLATE_WIDE = ((0.1213, 0.0), (0.1213, 0.0274), (0.0094, 0.0408), (-0.1022, 0.0408), (-0.1022, 0.0)), (-0.2544, -0.1363)
KEY_PLATE = ((0.1186, 0.0), (0.1186, 0.0170), (0.1160, 0.0228), (0.1111, 0.0260), (-0.1108, 0.0403), (-0.1123, 0.0))  # from the side
KEY_PLATE_WIDE = (-0.1309, 0.1309)
BALL, BALL_R, BALL_HIGH, BALL_RIM, BALL_SIDES, BALL_ROWS = (-0.1956, -0.0324, 0.0408), 0.0275, 0.0221, 0.0341, 12, 4  # 16 by 5 goes over the budget
BALL_KEYS = ((-0.2179, -0.0811), (-0.1945, -0.0880), (-0.1714, -0.0814))  # half as wide as the next number
BALL_KEY, BALL_KEY_TOP = 0.0056, 0.0457
WHEEL, WHEEL_R, WHEEL_WIDE = (-0.0963, 0.0300), 0.0140, 0.0066  # a dial let into the plate behind the keys: its axle, from the side
KEYS_LEFT, KEY_WIDE, KEY_GAP, KEY_HIGH, KEY_SLOPE = -0.0866, 0.01735, 0.0003, 0.0085, 0.0028
KEY_ROWS = (  # far and near edge, then top and bottom of the row in the photo, 1000 pixels high
    (-0.0795, -0.0621, 165, 238),
    (-0.0620, -0.0444, 240, 313),
    (-0.0400, -0.0227, 333, 405),
    (-0.0225, -0.0048, 408, 480),
    (-0.0047, 0.0130, 482, 552),
    (0.0132, 0.0308, 553, 625),
    (0.0310, 0.0486, 627, 698),
    (0.0487, 0.0663, 700, 772),
    (0.0664, 0.0841, 773, 847),
)
KEY_PHOTO = (989.0, 87.9, 2000.0, 1000.0)  # its left end and one key in that photo, and the photo's size
WIDE_ROW, WIDE_KEYS = 2, (1.5, 1.0, 6.0, 1.5)  # the row of four, in keys
IN_PICTURES = "pictures #FFFFFF"  # the look of a face whose colour is its photo's

FLIGHT_KEYBOARD = ((0.6151, -3.3560, 0.6615), 277.3)
FLIGHT_BODY = (  # from the side; its rear rib is 7 mm lower than DN's, which stood in the table over it
    (0.0960, 0.0),
    (0.0960, 0.0060),
    (0.0800, 0.0200),
    (0.0520, 0.0185),
    (-0.0580, 0.0265),
    (-0.0660, 0.0335),
    (-0.0830, 0.0335),
    (-0.0976, 0.0220),
    (-0.0976, 0.0),
)
FLIGHT_WIDE, FLIGHT_LEFT, FLIGHT_UNIT = 0.2437, -0.2340, 0.0208
FLIGHT_ROWS = (  # middle of a row, then its keys in units, gaps as negative numbers
    (-0.0460, (1.5, -0.5, 2, 2, 2, 2, -0.5, 1.5, 1.5, 1.5, -0.25, 1.5, 1.5, -0.25, 2, 2)),
    (-0.0255, (1.5, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5, 3, -0.25, 1.5, 1.5, -0.25, 1, 1, 2)),
    (-0.0090, (2.25, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5, 2.25, -0.25, 1.5, 1.5, -0.25, 1, 1, 1, 1)),
    (0.0075, (2.5, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5, 2, -3.5, 1, 1, 1, 1)),
    (0.0240, (3, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5, 3, -1.25, 1, -1.25, 2, 1, 1)),
    (0.0405, (2, 1.5, 8, 1.5, 2, -0.25, 1, 1, 1, -0.25, 2, 2)),
)
FLIGHT_DEEP, FLIGHT_HIGH, FLIGHT_SLOPE = 0.0158, 0.0075, 0.0022
COMPUTER_KEYS = (  # the dark tops of the computer keyboards, which take the picture: middle, faces and leans back; their size
    ((-2.3728, -2.7912, 0.3940), (297.4, 86.8)),
    ((-0.5777, 0.5985, 0.6852), (158.0, 86.8)),
    ((0.5416, 1.0074, 0.8217), (307.4, 86.8)),
)
COMPUTER_KEYS_SIZE = (0.3947, 0.1200)

# ================================================================ panels (D), right and up from the middle of each; photo pixels as measured
DESK_SLOPES = (((-0.0566, -0.1948, 0.9792), 0.7845), ((-0.1262, -0.2259, 0.9659), 0.7663))  # of the centre desk: normal, distance from the origin
OVER_DESK, PLATE_FOOT, BUTTON_HIGH = 0.004, -0.004, 0.012
PANELS = {  # picture: which slope, middle, size
    "lights": (0, (0.5058, 0.1324, 0.8685), (0.2778, 0.2133)),
    "generator": (1, (-0.0654, 0.2947, 0.8611), (0.1238, 0.1157)),
    "landing": (0, (0.8341, -0.0887, 0.8449), (0.2794, 0.1868)),
    "landing again": (0, (0.8970, 0.1199, 0.8836), (0.2794, 0.1868)),
}
BUTTONS = {  # photo size, then left, top, right, bottom
    "lights": (
        (860, 660),
        *((150 + 64.1 * k, 97, 150 + 64.1 * k + 62, 153) for k in range(9)),
        *((150 + 65 * k, 205, 150 + 65 * k + 63, 262) for k in range(3)),
        *((147 + 65 * k, 311, 147 + 65 * k + 63, 368) for k in range(3)),
        *((592 + 68 * k, 205, 592 + 68 * k + 66, 262) for k in range(2)),
        *((592 + 68 * k, 311, 592 + 68 * k + 66, 368) for k in range(2)),
    ),
    "generator": (
        (500, 470),
        (130, 92, 208, 155),
        (212, 92, 294, 155),
        (298, 92, 375, 155),
        (100, 203, 182, 266),
        (333, 203, 418, 266),
        (333, 312, 418, 375),
    ),
    "landing": ((840, 560),),
    "radar panel": (
        (1500, 430),
        *((32 + 96 * k, 72, 88 + 96 * k, 140) for k in (0, 1)),
        *((46 + 68 * k, 230, 104 + 68 * k, 298) for k in (0, 1)),
        *((239 + 70 * i, 74 + 79 * j, 297 + 70 * i, 142 + 79 * j) for j in (0, 1, 2) for i in (0, 1)),
    ),
}
KNOBS = {  # photo pixels of the middle, and the radius in metres
    "lights": ((312, 32, 0.0050), (560, 34, 0.0085)),
    "generator": ((148, 343, 0.0070), (262, 338, 0.0078)),
    "landing": ((290, 405, 0.0090),),
    "radar panel": tuple((x, y, 0.0098) for y in (106, 328) for x in (490, 680, 861, 1045, 1231, 1417)),
}
KNOB_SIDES, KNOB_RINGS = 10, ((0.0, 1.0), (0.010, 0.88), (0.014, 0.70))  # height in metres, part of the radius
KNOB_RINGS_SMALL = ((-0.001, 0.0070), (0.008, 0.0060))  # the one on a radar monitor, in metres
DIGITS = (100, 55, 335, 165)  # the red digits of a landing-system panel, in its photo
RADAR_PANEL = ((-4.0318, -0.4013, 0.8448), (4.6, 15.1), (0.3370, 0.0958))  # on bearing 193
RADAR_PANEL_DEEP, RADAR_PANEL_PAINT, RADAR_SLIDER = 0.075, "#17181A", ((133, 330, 177, 372), 0.010)
RADAR_PANEL_ROOM = ((-0.172, -0.080, -0.0505), (0.172, 0.060, 0.0505))

# ================================================================ lamps (D): the middle of the lens and the way it looks, right to 2 degrees
LAMP_SIDES, LAMP_NECK_SIDES, LENS = 10, 6, "#8F9498"  # 12 sides go over the budget once the step between body and hood is closed
LAMP_HANGER = 0.010  # half as wide as the bar that holds a rail to the ceiling above each lamp (C)
SQUARE = tuple((LAMP_HANGER * a, LAMP_HANGER * b) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)))
LAMP_NECK = ((-0.270, 0.0135), (-0.172, 0.0135))
LAMP_BODY = ((-0.176, 0.0135), (-0.158, 0.0340), (-0.082, 0.0340), (-0.074, 0.0410), (0.0, 0.0410), (0.0, 0.0345))
LAMPS = (
    (3.7440, 0.8566, 3.2154, 0.3299, -0.0126, -0.9439),
    (3.7856, 0.2257, 3.2092, -0.0321, -0.0084, -0.9994),
    (3.9696, -0.6301, 3.2132, 0.2375, 0.0250, -0.9711),
    (3.7383, -1.2571, 3.2154, 0.2779, -0.1783, -0.9439),
    (3.4540, -1.8218, 3.2092, -0.0320, 0.0090, -0.9994),
    (3.1849, -2.3343, 3.1655, 0.0254, -0.0215, -0.9994),
    (2.6920, -2.7303, 3.1718, -0.1789, 0.2775, -0.9439),
    (2.2215, -3.2049, 3.1696, -0.2265, 0.0757, -0.9711),
    (1.6555, -3.5481, 3.2308, 0.0131, -0.0306, -0.9994),
    (1.0377, -3.6825, 3.2371, -0.0363, 0.3281, -0.9439),
    (0.4049, -3.8974, 3.2349, -0.1689, 0.1688, -0.9711),
    (-0.4027, -3.9947, 3.2247, -0.0059, -0.0327, -0.9994),
    (-0.9921, -3.7657, 3.2310, 0.1508, 0.2937, -0.9439),
    (-1.6383, -3.5956, 3.2288, -0.0477, 0.2340, -0.9711),
    (-2.3272, -3.1903, 3.2050, -0.0215, -0.0254, -0.9994),
    (-2.7231, -2.6974, 3.2113, 0.2772, 0.1802, -0.9438),
    (-3.1977, -2.2270, 3.2091, 0.0757, 0.2265, -0.9711),
    (-3.7278, -1.6243, 3.2056, -0.0313, -0.0112, -0.9994),
    (-3.8243, -0.9995, 3.2119, 0.3297, 0.0162, -0.9439),
    (-4.0001, -0.3547, 3.2097, 0.1788, 0.1583, -0.9711),
    (-4.0518, 0.4515, 3.2053, -0.0327, 0.0059, -0.9994),
    (-3.8229, 1.0409, 3.2116, 0.2937, -0.1508, -0.9439),
    (-3.6528, 1.6871, 3.2094, 0.2340, 0.0477, -0.9711),
    (-3.2595, 2.3596, 3.2047, -0.0253, 0.0215, -0.9994),
    (-2.7666, 2.7555, 3.2110, 0.1803, -0.2772, -0.9438),
    (-2.2961, 3.2301, 3.2088, 0.2265, -0.0757, -0.9711),
    (-1.6402, 3.7569, 3.2141, -0.1583, 0.1788, -0.9711),
    (-0.9955, 3.9327, 3.2163, -0.0175, 0.3302, -0.9438),
    (-0.3706, 4.0292, 3.2100, 0.0112, -0.0313, -0.9994),
    (0.3370, 4.1224, 3.2148, -0.0477, 0.2340, -0.9711),
    (0.9833, 3.9523, 3.2170, 0.1508, 0.2937, -0.9439),
    (1.5726, 3.7234, 3.2107, -0.0059, -0.0327, -0.9994),
    (2.3340, 3.1962, 3.2093, 0.0757, 0.2265, -0.9711),
    (2.8086, 2.7258, 3.2115, 0.2775, 0.1789, -0.9439),
    (3.2045, 2.2328, 3.2052, -0.0215, -0.0254, -0.9994),
    (3.6250, 1.5142, 3.2132, 0.1919, 0.1421, -0.9711),
)

# ================================================================ what DN's things that gate 13 counts fill (D)
PHONES = (((-3.706, 0.217, 0.943), (-3.540, 0.438, 1.152)), ((0.375, 0.417, 0.811), (0.596, 0.582, 1.020)))
BINS = (
    ((-3.366, -0.298, -0.002), (-3.130, 0.036, 0.358)),
    ((-2.444, -2.457, -0.002), (-2.126, -2.139, 0.358)),
    ((-0.606, -3.342, -0.002), (-0.271, -3.106, 0.358)),
    ((1.218, -3.094, -0.002), (1.554, -2.831, 0.358)),
    ((3.112, -0.306, -0.002), (3.337, 0.026, 0.358)),
)
THING_ROOM, THING_OFF = 0.012, 0.02

# ================================================================ radio and strip printer (D), about the places named: right, forward, up
RADIO = ((-4.0767, -0.0167, 0.3780), (8.2, 17.0))  # the foot of its back edge, on the desk
RADIO_SIZE, RADIO_PLATE = ((-0.124, 0.0, 0.0), (0.124, 0.270, 0.079)), ((-0.104, 0.030), (0.036, 0.230))
RADIO_FRONT, RADIO_LIP = ((-0.112, 0.270, 0.008), (0.112, 0.276, 0.066)), ((-0.124, 0.262, 0.068), (0.124, 0.292, 0.079))
RADIO_WINDOW, RADIO_KEYS = ((-0.070, 0.276, 0.022), (-0.004, 0.279, 0.056)), (0.018, 0.034, 0.050, 0.066)
RADIO_KNOBS, RADIO_KNOB = ((0.092, 0.050), (0.092, 0.024), (-0.094, 0.040)), 0.009
RADIO_HANDLE, RADIO_HANDLE_OUT = (0.205, 0.020), 0.131  # where the folded handle that props its front up is joined, and how far out
RADIO_ROOM = ((-4.140, -0.170, 0.376), (-3.790, 0.160, 0.560))
PRINTER = ((-0.4802, -3.6224, 0.0), 304.2)  # the middle of its front
PRINTER_BOXES = (
    ((-0.093, -0.241, 0.497), (0.093, 0.0, 0.611), DARK),
    ((-0.090, -0.238, 0.411), (0.090, -0.006, 0.4985), DARK),
    ((-0.076, -0.222, DESK), (0.076, -0.020, 0.412), BLACK),
    ((0.012, -0.465, DESK), (0.065, -0.275, 0.413), BLACK),
    ((-0.078, 0.0, 0.530), (0.050, 0.004, 0.602), RADAR_PANEL_PAINT),
    ((0.020, 0.004, 0.574), (0.032, 0.009, 0.584), "#2F4F86"),
    ((-0.060, -0.006, 0.506), (0.060, 0.002, 0.520), RADAR_PANEL_PAINT),
)
PRINTER_WINDOW = ((-0.034, 0.004, 0.561), (0.060, 0.024))
PRINTER_ROOM = ((-0.095, -0.2425, 0.410), (0.095, 0.0135, 0.613))

# ================================================================ the mod folder (brief, "Place")
VERSION, OTHERS_VERSION = "1.3.0", "1.2.0"  # with the cab, and what the newest of the other scripts gives
AUTHOR = "TowerCab 3D. Tower cab by DN"
ENTRY = {
    "id": "cab",
    "role": "cab",
    "modelFile": "cab.glb",
    "scale": 1,
    "position": {"lat": 37.719474, "lon": -122.221899, "height": CARPET_HEIGHT, "rotation": AXIS},
}

# ================================================================ pictures (brief, "Pictures"); places from 0 to 1 from the left and the top
# Beside the cut, never in the repo: the SHA-256 of each name of a person or maker that the gate looks for, in small letters, one a line.
NAMES = "cab-names.txt"
READ = (90, 279, 385, 406, 417, 600, 794)  # the only pictures of DN's that cab_cut.py may open
PHOTO_OF = {"radar panel": 90, "computer keys": 385, "lights": 406, "generator": 417, "radar keys": 600}
PHOTO_EDGE, PHOTO_QUALITY = 6, 90  # pixels of its own edge colour round each photo in the sheet, and how well the sheet is kept as JPEG
LIGHTEST = "#A8A8A4"  # nothing on a screen is lighter, or it blinds the cab at night
SCREEN_PICTURES = {"radar": 1024, "info": 1024, "flow": 512, "clearance": 512, "lights": 512, "desk": 512}  # pixels a side
GREY_BAR, DARK_BAR = "#6A6C6A", "#3A3B3A"  # bars that stand for lines of writing
AMBER, GREEN, BLUE = "#A89A30", "#2C6A34", "#24408A"
RADAR_GROUND, RADAR_INK, RADAR_TARGET = "#050606", "#7E8A80", "#A0A09C"
RADAR_TARGETS = ((690, 562), (842, 584), (455, 470), (318, 660), (628, 262))  # pixels: two on the way in to Oakland, three passing (C)
FLOW_SCALES, FLOW_WIDE = (0.38, 0.55, 0.70, 0.78, 0.86, 0.94), 0.015
RUNWAYS = (  # bearing and metres of both ends from the tower (brief)
    ((268.6, 1682), (160.8, 2113)),
    ((359.6, 1224), (68.3, 1601)),
    ((340.6, 1086), (77.4, 1435)),
    ((357.6, 2313), (7.2, 1334)),
)
RUNWAY_ROOM = (0.10, 0.20, 0.75, 0.85)
VOICE_KEYS, VOICE_GREEN = (9, 7), (3, 4)  # columns and rows of keys; the columns with a green bar
DIGIT_RED, DIGIT_GROUND = "#A82A22", "#120606"
LANDING_SIZE = (512, 256)  # the panel's drawing is laid out on so many units
LANDING_GROUND, LANDING_INK, LANDING_SCREW = "#2B1F12", "#B59B72", "#8A6C40"  # brown, buff and brass, as on DN's panel (D)
LANDING_CORNER = 6  # units cut off each corner of a frame
LANDING_FRAMES = ((216, 72, 446, 126), (216, 132, 446, 228), (76, 102, 190, 162), (76, 172, 190, 228))
LANDING_WORDS = (  # left, top, height, words
    (176, 5, 9, "LANDING SYSTEM STATUS"),
    (112, 84, 7, "RUNWAY"),
    (112, 110, 7, "NORMAL"),
    (112, 124, 7, "ALARM"),
    (112, 138, 7, "BYPASS"),
    (112, 188, 7, "TEST"),
    (112, 208, 7, "SILENCE"),
    (330, 98, 7, "LOCALIZER"),
    (330, 113, 7, "GLIDESLOPE"),
    (330, 148, 7, "INNER MKR"),
    (330, 163, 7, "MIDDLE MKR"),
    (330, 178, 7, "OUTER MKR"),
    (330, 202, 7, "DME"),
)
LANDING_LAMPS = (  # right, down, which paint; the row at the top is unlit but for one, as on DN's panel
    (250, 42, 0),
    (307, 42, 0),
    (365, 42, 1),
    (424, 42, 0),
    (308, 101, 1),
    (308, 116, 1),
    (308, 151, 0),
    (308, 166, 0),
    (308, 181, 0),
    (308, 205, 1),
    (100, 87, 2),
    (100, 141, 2),
    (100, 191, 2),
    (100, 211, 2),
)
LANDING_LAMP_PAINTS = (("#46351F", 5.0), ("#B2DC22", 9.0), ("#CDB995", 7.0))  # off, on, and a push button: colour and pixels across (D)

CARPET_PAINTS, CARPET_LOOPS = (
    ("#23282D", "#363C43", "#4A5159"),
    ((3.5, 9.0), (2.0, 3.5)),
)  # darkest, middle, lightest; loops and their threads, waves in pixels of 2 mm
LAMINATE_PAINT, LAMINATE_FLECKS, FLECK = "#73777B", (2.0, 4.0), 5.0  # L* up and down
WOOD_PAINT, WOOD_GRAIN, WOOD_DEPTH = "#7E5138", (3.0, 40.0, 160.0), 4.0  # waves across the grain, shortest and longest, and shortest along it, pixels
CEILING_LINE, CEILING_LINE_PAINT = 0.02, "#616466"
SEEDS = {"carpet": 11, "laminate": 12, "wood": 13}

# Capitals as strokes on a grid 4 wide and 6 high: each word is one line through points, two figures a point, right and up.
STROKES = {
    "0": "100105163645413010",
    "1": "152620",
    "2": "05163645440040",
    "3": "0516364544334241301001 1333",
    "4": "30360242",
    "5": "460603334241301001",
    "6": "4536160501103041423303",
    "7": "064610",
    "8": "13040516364544331302011030414233",
    "9": "4313040516364541301001",
    "A": "002640 1232",
    "B": "00063645443303 3342413000",
    "C": "4536160501103041",
    "D": "00062644422000",
    "E": "46060040 0333",
    "F": "460600 0333",
    "G": "45361605011030414323",
    "H": "0006 4046 0343",
    "I": "2026",
    "K": "0006 4602 1340",
    "L": "060040",
    "M": "0006234640",
    "N": "00064046",
    "O": "100105163645413010",
    "P": "00063645443303",
    "R": "00063645443303 2340",
    "S": "453616050413334241301001",
    "T": "0646 2026",
    "U": "060110304146",
    "V": "062046",
    "W": "0610233046",
    "X": "0046 0640",
    "Y": "062346 2023",
    "Z": "06460040",
    "/": "0046",
    "-": "1333",
    ".": "2021",
    ":": "2122 2425",
    " ": "",
}
LETTER_STEP, LEAST_LETTER = 5.6, 6  # from one letter to the next, on that grid; pixels under which writing is a bar


def paint_of(picture, colour, alpha, group):
    """The material and the paint (hex) that stand for one of DN's."""
    if group == "sink":
        return "cab_metal", SINK
    if group == "coffee machine" and alpha < 1:
        return "cab_plain", POT
    if picture >= 0:
        return next(((m, h) for low, high, m, h in PICTURES if low <= picture <= high), ("cab_plain", DARK))
    stored = to_hex(textures.to_srgb(colour))
    if group == "chairs" and stored in FOOT_RING:
        return "cab_metal", METAL
    return "cab_plain", PLAIN.get(stored) or held(colour)


def to_hex(srgb):
    return "#" + "".join(f"{round(float(c) * 255):02X}" for c in np.clip(srgb, 0, 1))


def held(linear):
    """The same hue with its chroma and lightness brought within the brief's limits, as hex."""
    to_xyz = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
    white = np.array([0.9505, 1.0, 1.089])
    x = to_xyz @ np.asarray(linear, float) / white
    f = np.where(x > 0.008856, np.cbrt(x), 7.787 * x + 16 / 116)
    light, a, b = 116 * f[1] - 16, 500 * (f[0] - f[1]), 200 * (f[1] - f[2])
    less = min(1.0, CHROMA_MOST / max(math.hypot(a, b), 1e-9))
    y = (min(max(light, LIGHT_LEAST), LIGHT_MOST) + 16) / 116
    g = np.array([y + a * less / 500, y, y - b * less / 200])
    return to_hex(textures.to_srgb(np.linalg.solve(to_xyz, np.where(g > 0.2069, g**3, (g - 16 / 116) / 7.787) * white)))


# ================================================================ pictures
class Drawing:
    """A picture made of boxes, lines and capitals, as rows from the top. Every place counts in units of a part of it."""

    def __init__(self, wide, high, colour):
        self.pixels = textures.blank(wide, high, textures.rgb(colour))

    def part(self, left, top, wide, high, units=(1.0, 1.0)):
        """The function that turns units of a part of the picture, given in pixels, into pixels."""
        return lambda x, y: (left + x / units[0] * wide, top + y / units[1] * high)

    def box(self, corners, colour):
        """A filled box between two corners in pixels: left, top, right, bottom."""
        left, top, right, bottom = (round(c) for c in corners)
        self.pixels[top:bottom, left:right] = textures.rgb(colour)

    def line(self, points, thick, colour):
        """A line through points, with soft edges."""
        for a, b in pairwise(np.asarray(points, float)):
            low, high = np.floor(np.minimum(a, b) - thick - 1).astype(int), np.ceil(np.maximum(a, b) + thick + 1).astype(int)
            low = np.maximum(low, 0)
            high = np.maximum(np.minimum(high, self.pixels.shape[1::-1]), low)
            y, x = np.mgrid[low[1] : high[1], low[0] : high[0]] + 0.5
            way = b - a
            along = np.clip(((x - a[0]) * way[0] + (y - a[1]) * way[1]) / max(way @ way, 1e-9), 0, 1)
            off = np.hypot(x - a[0] - along * way[0], y - a[1] - along * way[1])
            part = np.s_[low[1] : high[1], low[0] : high[0]]
            self.pixels[part] = textures.blend(self.pixels[part], textures.rgb(colour), np.clip(thick / 2 + 0.5 - off, 0, 1))

    def ring(self, corners, thick, colour):
        left, top, right, bottom = corners
        self.line([(left, top), (right, top), (right, bottom), (left, bottom), (left, top)], thick, colour)

    def text(self, place, high, words, colour, narrow=1.0):
        """Capitals drawn from strokes; place is their top left corner in pixels. Too small to be read, they are one bar."""
        left, top = place
        across, up = high / 6 * narrow, high / 6
        if high < LEAST_LETTER:
            self.box((left, top, left + LETTER_STEP * across * len(words), top + high), colour)
            return
        for i, letter in enumerate(words):
            for stroke in STROKES[letter].split():
                points = [
                    (left + (i * LETTER_STEP + int(a)) * across, top + (6 - int(b)) * up) for a, b in zip(stroke[::2], stroke[1::2], strict=True)
                ]
                self.line(points, max(high / 7, 1.1), colour)

    def middle(self, corners, high, words, colour, narrow=1.0):
        """Capitals in the middle of a box."""
        left, top, right, bottom = corners
        wide = (LETTER_STEP * (len(words) - 1) + 4) * high / 6 * narrow
        self.text(((left + right - wide) / 2, (top + bottom - high) / 2), high, words, colour, narrow)

    def writing(self, corners, rows, colour, fill=0.55):
        """Rows of bars that stand for lines of writing, each a few words long; the lengths repeat on every run."""
        left, top, right, bottom = corners
        step = (bottom - top) / rows
        for row in range(rows):
            x, words = left, 3 + (row * 5) % 4
            for word in range(words):
                long = (right - left) * (0.07 + 0.035 * ((row * 3 + word * 7) % 5))
                if x + long > right:
                    break
                self.box((x, top + row * step, x + long, top + (row + fill) * step), colour)
                x += long + (right - left) * 0.02

    def paste(self, left, top, pixels):
        high, wide = pixels.shape[:2]
        self.pixels[top : top + high, left : left + wide] = pixels


def scaled(corners, size):
    return tuple(c * size for c in corners)


def draw_radar(lines):
    """DN's map of the Bay, drawn anew from where its lines lie, with five targets and no callsign."""
    size = SCREEN_PICTURES["radar"]
    made = Drawing(size, size, RADAR_GROUND)
    made.pixels = textures.blend(made.pixels, textures.rgb(RADAR_INK), lines / 255)
    for x, y in RADAR_TARGETS:
        made.box((x - 4, y - 4, x + 4, y + 4), RADAR_TARGET)
        made.box((x + 12, y - 12, x + 42, y - 8), RADAR_TARGET)
    return made


def draw_info(size):
    """The information screen: buttons, wind and pressure, two reports and four notes, none of which can be read."""
    made, at = Drawing(size, size, "#6F6B63"), lambda *corners: scaled(corners, size)
    for k in range(10):
        top = 0.092 + 0.0895 * k
        box, paint = at(0.012, top, 0.118, top + 0.080), {0: BLUE, 5: "#A83C2C"}.get(k, "#8A867C")
        made.box(box, "#4C4943")
        made.box((box[0], box[1], box[2] - 3, box[3] - 3), paint)
        for row in range(1 + k % 2):
            y, wide = top + 0.034 - 0.012 * (k % 2) + 0.024 * row, 0.030 - 0.006 * ((k + row) % 3)
            made.box(at(0.065 - wide, y, 0.065 + wide, y + 0.012), LIGHTEST if k in (0, 5) else DARK_BAR)
    for left, right, words, high in ((0.150, 0.462, "000/00", 58), (0.470, 0.752, "OAKLAND ATCT", 29), (0.760, 0.985, "29.92", 58)):
        made.box(at(left, 0.092, right, 0.180), "#0A0B0A")
        made.middle(at(left, 0.092, right, 0.180), high, words, AMBER, 0.74)
    for top in (0.198, 0.312):
        made.box(at(0.150, top, 0.985, top + 0.104), "#0A0B0A")
        made.writing(at(0.162, top + 0.018, 0.900, top + 0.100), 2, AMBER, 0.42)
    for box, rows in (
        ((0.150, 0.434, 0.562, 0.482), 1),
        ((0.150, 0.494, 0.562, 0.732), 4),
        ((0.150, 0.852, 0.562, 0.985), 2),
        ((0.576, 0.434, 0.985, 0.985), 6),
    ):
        made.box(at(*box), LIGHTEST)
        left, top, right, _ = box
        made.writing(at(left + 0.012, top + 0.014, right - 0.05, top + 0.014 + 0.050 * rows), rows, GREY_BAR, 0.40)
    made.box(at(0.150, 0.744, 0.562, 0.840), BLUE)
    made.writing(at(0.162, 0.780, 0.500, 0.830), 1, AMBER, 0.45)
    return made


def draw_flow(size):
    """The planning screen: two tables, and six upright scales in runs of green and yellow, one of them with some red."""
    made, at = Drawing(size, size, "#050505"), lambda *corners: scaled(corners, size)
    made.box(at(0, 0, 1, 0.022), "#2A2C2E")
    for top, bottom, rows in ((0.05, 0.46, 13), (0.50, 0.92, 13)):
        made.ring(at(0.006, top, 0.300, bottom), 1.0, "#55585A")
        made.box(at(0.006, top, 0.300, top + 0.024), "#3A3C3E")
        for row in range(rows):
            y = top + 0.040 + 0.028 * row
            for column in range(4):
                if (row * 3 + column * 5) % 7 and row < rows - 3:
                    made.box(at(0.016 + 0.072 * column, y, 0.060 + 0.072 * column + 0.004 * ((row + column) % 3), y + 0.011), GREY_BAR)
    draw_flow_scales(made, at)
    return made


def draw_flow_scales(made, at):
    for k, x in enumerate(FLOW_SCALES):
        y, runs = 0.06, [0.05 + 0.021 * ((k * 5 + i * 3) % 6) for i in range(12)]
        for i, run in enumerate(runs):
            paint = "#8A2C24" if (k, i) == (3, 3) else (GREEN, AMBER)[(i + k) % 2]
            made.box(at(x - FLOW_WIDE / 2, y, x + FLOW_WIDE / 2, min(y + run, 0.90)), paint)
            y = min(y + run, 0.90)
        for side in (-1, 1):
            made.line([at(x + side * 0.013, 0.06), at(x + side * 0.013, 0.90)], 1.0, "#8F9498")
        for tick in np.arange(0.06, 0.91, 0.028):
            made.line([at(x + 0.013, tick), at(x + 0.020, tick)], 1.0, "#8F9498")
        made.box(at(x - 0.022, 0.92, x + 0.022, 0.932), LIGHTEST)


def draw_clearance(size):
    made, at = Drawing(size, size, LIGHTEST), lambda *corners: scaled(corners, size)
    made.box(at(0, 0, 1, 0.05), DARK)
    for k in range(5):
        made.box(at(0.60 + 0.079 * k, 0.010, 0.668 + 0.079 * k, 0.040), "#2C7A34")
    made.box(at(0, 0.05, 1, 0.09), GREEN)
    made.middle(at(0, 0.05, 1, 0.09), 12, "D-ATIS", LIGHTEST)
    made.writing(at(0.05, 0.13, 0.95, 0.27), 3, GREY_BAR, 0.36)
    made.ring(at(0.03, 0.115, 0.97, 0.285), 1.0, "#8F9498")
    made.writing(at(0.05, 0.36, 0.95, 0.69), 7, GREY_BAR, 0.36)
    made.ring(at(0.03, 0.34, 0.97, 0.72), 1.0, "#8F9498")
    made.line([at(0.03, 0.88), at(0.97, 0.88)], 1.5, GREEN)
    return made


def draw_lights(size):
    """The airfield lights screen: Oakland's four runways, north up, and the keys beside them."""
    made, at = Drawing(size, size, "#18284A"), lambda *corners: scaled(corners, size)
    ends = np.array([[(d * math.sin(math.radians(b)), -d * math.cos(math.radians(b))) for b, d in runway] for runway in RUNWAYS])
    low, high = ends.min((0, 1)), ends.max((0, 1))
    room = np.array(RUNWAY_ROOM).reshape(2, 2)
    scale = ((room[1] - room[0]) / (high - low)).min()
    for runway in room.mean(0) + (ends - (low + high) / 2) * scale:
        made.line(runway * size, 6.0, "#8A8A88")
    for k in range(16):
        left, top = 0.80 + 0.095 * (k % 2), 0.06 + 0.098 * (k // 2)
        made.box(at(left, top, left + 0.082, top + 0.080), "#2C7A34" if k in (1, 4, 5, 10, 13) else LIGHTEST)
        made.box(at(left + 0.018, top + 0.034, left + 0.064, top + 0.046), DARK_BAR)
    for k in range(5):
        made.box(at(0.10 + 0.112 * k, 0.05, 0.20 + 0.112 * k, 0.125), "#2C7A34" if k == 0 else LIGHTEST)
        made.box(at(0.122 + 0.112 * k, 0.082, 0.178 + 0.112 * k, 0.094), DARK_BAR)
    made.box(at(0.895, 0.880, 0.977, 0.960), "#A02C24")
    return made


def draw_desk(size):
    made, at = Drawing(size, size, "#2E4A5E"), lambda *corners: scaled(corners, size)
    made.box(at(0, 0.96, 1, 1), "#6A6E70")
    made.box(at(0.13, 0.11, 0.89, 0.83), "#1E2A34")
    made.box(at(0.133, 0.150, 0.887, 0.827), "#8F9498")
    made.box(at(0.150, 0.190, 0.870, 0.225), "#6A7074")
    for row in range(16):
        y = 0.225 + 0.036 * row
        made.line([at(0.150, y), at(0.870, y)], 1.0, "#7A7F83")
    for x in (0.150, 0.300, 0.500, 0.640, 0.870):
        made.line([at(x, 0.190), at(x, 0.225 + 0.036 * 15)], 1.0, "#7A7F83")
    return made


def draw_screens(wind):
    """The sheet of the small screens: voice panel, DN's wind display, clock, digits and the printer's window."""
    made = Drawing(SCREEN_SHEET, SCREEN_SHEET, "#050606")
    left, top, wide, high = PLACES["voice"]
    columns, rows = VOICE_KEYS
    for row in range(rows):
        for column in range(columns):
            x, y = left + 4 + column * (wide - 6) / columns, top + 3 + row * (high - 4) / rows
            box = (x, y, x + (wide - 6) / columns - 4, y + (high - 4) / rows - 4)
            made.box(box, "#7E84A4")
            made.box((box[0] + 1, box[1] + 1, box[2] - 1, box[3] - 1), "#1C2A7A")
            if row == rows - 1:
                made.middle(box, 13, str(column + 1), AMBER)
                continue
            made.box((x + 7, y + 7, x + 24 - 4 * ((row + column) % 3), y + 10), AMBER)
            made.box((x + 7, y + 14, x + 18 + 3 * ((row * 2 + column) % 3), y + 17), AMBER)
            if column in VOICE_GREEN:
                made.box((x + 5, y + 22, x + 27, y + 27), "#3C9A44")
    left, top, wide, high = PLACES["wind"]
    made.paste(left, top, wind / 255 * textures.rgb(LIGHTEST))
    for name, words, tall in (("clock", "12:00:00", 27), ("digits", "30", 54)):
        left, top, wide, high = PLACES[name]
        made.box((left - 3, top - 3, left + wide + 3, top + high + 3), DIGIT_GROUND)
        made.middle((left, top, left + wide, top + high), tall, words, DIGIT_RED, 0.72 if name == "clock" else 1.1)
    left, top, wide, high = PLACES["printer"]
    made.box((left - 3, top - 3, left + wide + 3, top + high + 3), "#3C7A34")
    made.writing((left + 10, top + 12, left + wide - 10, top + high - 8), 2, "#1C3A18", 0.5)
    return made


def draw_landing(wide, high):
    """The front of a landing-system panel. Its red digits are a small screen that stands before it."""
    made = Drawing(wide, high, LANDING_GROUND)
    place = made.part(0, 0, wide, high, LANDING_SIZE)
    x0, y0, x1, y1 = DIGITS
    made.box((x0 / 840 * wide - 4, y0 / 560 * high - 4, x1 / 840 * wide + 4, y1 / 560 * high + 4), "#0E0C0B")
    for left, top, right, bottom in LANDING_FRAMES:
        cut = LANDING_CORNER
        ends = ((left + cut, top), (right - cut, top), (right, top + cut), (right, bottom - cut))
        ends += ((right - cut, bottom), (left + cut, bottom), (left, bottom - cut), (left, top + cut), (left + cut, top))
        made.line([place(*end) for end in ends], 1.4, LANDING_INK)
    for left, top, tall, words in LANDING_WORDS:
        made.text(place(left, top), max(tall * high / LANDING_SIZE[1], LEAST_LETTER), words, LANDING_INK, 0.72)
    for x, y, kind in LANDING_LAMPS:
        spot = np.array(place(x, y))
        colour, across = LANDING_LAMP_PAINTS[kind]
        made.line([spot, spot + (0.01, 0)], across, colour)
    for x, y in ((8, 14), (504, 14), (8, 242), (504, 242)):
        spot = np.array(place(x, y))
        made.line([spot, spot + (0.01, 0)], 8.0, LANDING_SCREW)
        made.line([spot - (2.5, 1), spot + (2.5, 1)], 1.2, "#1C1A18")
    return made


def draw_pictures(photos):
    """The sheet of the kept photos and the drawn landing-system panel, each with some of its own edge round it."""
    made = Drawing(PICTURE_SHEET, PICTURE_SHEET, "#2A2C2E")
    left, top, wide, high = PLACES["landing"]
    found = {name: photos[str(number)] / 255 for name, number in PHOTO_OF.items()} | {"landing": draw_landing(wide, high).pixels}
    for name, pixels in found.items():
        left, top, wide, high = PLACES[name]
        if pixels.shape[:2] != (high, wide):
            raise ValueError(f"the picture {name} is {pixels.shape[1]} by {pixels.shape[0]} pixels, and its place {wide} by {high}")
        made.paste(left - PHOTO_EDGE, top - PHOTO_EDGE, np.pad(pixels, ((PHOTO_EDGE,) * 2, (PHOTO_EDGE,) * 2, (0, 0)), "edge"))
    return made


def waves(shape, seed, across, along):
    """Even noise without an edge, whose waves lie between two lengths in pixels each way. Its spread is 1."""
    noise = np.fft.fft2(np.random.default_rng(seed).standard_normal(shape))
    v, u = np.abs(np.fft.fftfreq(shape[0]))[:, None], np.abs(np.fft.fftfreq(shape[1]))[None]
    if along is None:  # the same every way
        far = np.hypot(u, v)
        keep = (far >= 1 / across[1]) & (far <= 1 / across[0])
    else:
        keep = (u >= 1 / across[1]) & (u <= 1 / across[0]) & (v <= 1 / along)
    made = np.fft.ifft2(noise * keep).real
    return made / made.std()


def draw_tiles():
    """Carpet, desk covering, wood and ceiling."""
    dark, middle, light = (textures.rgb(p) for p in CARPET_PAINTS)
    loops, threads = (waves((512, 512), SEEDS["carpet"] + 100 * k, band, None) for k, band in enumerate(CARPET_LOOPS))
    loops = np.clip((loops + threads) / 2.8, -1, 1)[..., None]
    carpet = middle + np.where(loops > 0, (light - middle) * loops, (middle - dark) * loops)
    flecks = np.clip(waves((256, 256), SEEDS["laminate"], LAMINATE_FLECKS, None) / 2, -1, 1)
    shortest, longest, along = WOOD_GRAIN
    grain = np.clip(waves((512, 256), SEEDS["wood"], (shortest, longest), along) / 2, -1, 1)
    ceiling = Drawing(256, 256, CEILING_PAINT)
    wide = CEILING_LINE / TILES["ceiling"][0] * 256
    ceiling.box((0, 0, 256, wide), CEILING_LINE_PAINT)
    ceiling.box((0, 0, wide, 256), CEILING_LINE_PAINT)
    level = lambda paint, noise, steps: np.clip(textures.rgb(paint) + noise[..., None] * steps / 100, 0, 1)  # near enough for a grey a few L* apart
    return {
        "carpet": carpet,
        "laminate": level(LAMINATE_PAINT, flecks, FLECK),
        "wood": level(WOOD_PAINT, grain, WOOD_DEPTH),
        "ceiling": ceiling.pixels,
    }


def photo_sheet(name, pixels):
    """An image that is kept as JPEG. Blender's exporter puts the bytes of a packed file into the GLB as they are."""
    drawn = textures.image(name + " drawn", pixels)
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / f"{name}.jpg"
        drawn.file_format = "JPEG"
        drawn.save(filepath=str(path), quality=PHOTO_QUALITY)
        made = bpy.data.images.load(str(path))
        made.pack()
    bpy.data.images.remove(drawn)
    made.name = name
    return made


def draw_all(photos):
    """Every image of the cab by its name. Blender counts the rows of an image from the bottom."""
    screens = {"radar": draw_radar(photos["794"])}
    makers = {"info": draw_info, "flow": draw_flow, "clearance": draw_clearance, "lights": draw_lights, "desk": draw_desk}
    screens |= {name: maker(SCREEN_PICTURES[name]) for name, maker in makers.items()}
    drawn = {name: made.pixels for name, made in screens.items()} | {"screens": draw_screens(photos["279"]).pixels} | draw_tiles()
    made = {name: textures.image(name, pixels[::-1]) for name, pixels in drawn.items()}
    return made | {"pictures": photo_sheet("pictures", draw_pictures(photos).pixels[::-1])}


def picture_of(material):
    """The keywords for textures.material that lay its picture on a material, as colour or as light."""
    if material in MONITORS:
        return {"glow_image": material.split("_")[2]}
    return {"glow_image": "screens"} if material == "screens" else {"base": material} if material in PICTURED else {}


# ================================================================ triangles as arrays
class Soup:
    """Finished triangles: corners and normals (n, 3, 3), material name and paint (hex) of each, and its places in the texture (n, 3, 2)."""

    FIELDS = ("corners", "normals", "material", "paint", "uv")

    def __init__(self, corners, normals, material, paint, uv=None):
        self.corners, self.normals, self.material, self.paint = corners, normals, np.asarray(material), np.asarray(paint)
        self.uv = np.zeros((len(corners), 3, 2)) if uv is None else uv

    def __len__(self):
        return len(self.corners)

    def turned(self, degrees, centre, to):
        """A copy turned about a point of the plan, anticlockwise from above, which then stands at another."""
        t = math.radians(degrees)
        turn = np.array([[math.cos(t), math.sin(t), 0], [-math.sin(t), math.cos(t), 0], [0, 0, 1]])
        return Soup((self.corners - [*centre, 0]) @ turn + [*to, 0], self.normals @ turn, self.material, self.paint, self.uv)

    def placed(self, place):
        """A copy that stands in the room as a place says. Its axes run right, forward and up, so left becomes right and the corners swap."""
        order = [0, 2, 1]
        corners, normals = place.world(self.corners), self.normals @ place.ways
        return Soup(corners[:, order], normals[:, order], self.material, self.paint, self.uv[:, order])

    def only(self, wanted):
        return Soup(*(getattr(self, f)[wanted] for f in Soup.FIELDS))

    def looks(self):
        return np.char.add(np.char.add(self.material.astype(str), " "), self.paint.astype(str))


def join(soups):
    soups = list(soups)
    return Soup(*(np.concatenate([getattr(s, f) for s in soups]) for f in Soup.FIELDS))


class Place:
    """Where a thing stands: a point, and the ways to the right, forward and up as rows, as somebody before it sees them."""

    def __init__(self, point, ways):
        self.point, self.ways = np.asarray(point, float), np.asarray(ways, float)

    def world(self, points):
        return np.asarray(points, float) @ self.ways + self.point

    def own(self, points):
        return (np.asarray(points, float) - self.point) @ self.ways.T


def facing(point, bearing, up=0.0, roll=0.0):
    """The place of a thing that looks to a bearing, leans back by up and is rolled to the left, in degrees."""
    out = ray(bearing, up)
    right = np.array([-math.sin(turn(bearing)), math.cos(turn(bearing)), 0.0])
    high, t = np.cross(out, right), math.radians(roll)
    return Place(point, [math.cos(t) * right + math.sin(t) * high, out, math.cos(t) * high - math.sin(t) * right])


def along(point, way):
    """The place of a thing whose forward runs along a way."""
    way = normalised(np.asarray(way, float))
    right = normalised(np.cross(way, (0.0, 1.0, 0.0) if abs(way[1]) < 0.9 else (1.0, 0.0, 0.0)))
    return Place(point, [right, way, np.cross(way, right)])


class Parts:
    """The shapes of one thing in its own axes: right, forward and up. Each face is turned away from the middle of its shape."""

    def __init__(self):
        self.corners, self.look, self.uv = [], [], []
        self.paint = CONSOLE

    def face(self, points, look, away, uv=None):
        """One flat convex face. away is a rough outward direction; uv gives a point's place in the texture, and then the face stays flat."""
        points = [np.asarray(p, float) for p in points]
        flat = sum(np.cross(points[i] - points[0], points[i + 1] - points[0]) for i in range(1, len(points) - 1))
        points = points[::-1] if flat @ np.asarray(away, float) < 0 else points
        for i in range(1, len(points) - 1):
            corner = [points[0], points[i], points[i + 1]]
            self.corners.append(corner)
            self.look.append(look)
            self.uv.append([uv(p) for p in corner] if uv else [(np.nan, np.nan)] * 3)

    def loft(self, rings, look, ends=(True, True), uv=None):
        """A closed shape through loops of points with the same number each. ends says which of its two ends are closed."""
        rings = [np.asarray(r, float) for r in rings]
        middle = np.concatenate(rings).mean(0)
        for one, two in pairwise(rings):
            for i in range(len(one)):
                j = (i + 1) % len(one)
                corner = [one[i], one[j], two[j], two[i]]
                self.face(corner, look, sum(corner) / 4 - (one.mean(0) + two.mean(0)) / 2, uv)
        for ring, wanted in zip((rings[0], rings[-1]), ends, strict=True):
            if wanted:
                self.face(ring, look, ring.mean(0) - middle, uv)

    def box(self, low, high, look, **more):
        """An upright block between two opposite corners."""
        (x0, y0, z0), (x1, y1, z1) = low, high
        plan = ((x0, y0), (x1, y0), (x1, y1), (x0, y1))
        self.loft([[(x, y, z) for x, y in plan] for z in (z0, z1)], look, **more)

    def prism(self, outline, spot, ends, look):
        """An outline of any shape carried from one end to the other. spot(point, end) is where a point of it lies."""
        middle = np.mean([spot(p, e) for p in outline for e in ends], axis=0)
        wise = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(outline, [*outline[1:], outline[0]], strict=True)) > 0
        origin, one, two = (np.array(spot(p, 0.0), float) for p in ((0, 0), (1, 0), (0, 1)))
        for a, b in zip(outline, [*outline[1:], outline[0]], strict=True):
            out = (b[1] - a[1]) * (one - origin) - (b[0] - a[0]) * (two - origin)
            self.face([spot(a, ends[0]), spot(b, ends[0]), spot(b, ends[1]), spot(a, ends[1])], look, out if wise else -out)
        for end in ends:
            points = [np.array(spot(p, end), float) for p in outline]
            for t in tessellate_polygon([[(p[0], p[1], 0.0) for p in outline]]):
                self.face([points[i] for i in t], look, sum(points) / len(points) - middle)

    def lathe(self, axle, rings, sides, look, ends=(False, True)):
        """A round shape about a forward axle: rings hold how far forward and how wide."""
        turns = 2 * np.pi * (np.arange(sides) + 0.5) / sides
        x, y, z = axle
        self.loft([[(x + r * math.cos(t), y + s, z + r * math.sin(t)) for t in turns] for s, r in rings], look, ends)

    def soup(self):
        """The shapes as finished triangles, still in their own axes."""
        corners, look, uv = np.array(self.corners, float), np.array(self.look), np.array(self.uv, float)
        spread = np.isfinite(uv[:, 0, 0])
        made = [finish(corners[~spread], look[~spread])] if (~spread).any() else []
        if spread.any():
            face = normalised(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]))[spread]
            names = [x.split() for x in look[spread]]
            made.append(Soup(corners[spread], np.repeat(face[:, None], 3, 1), [n[0] for n in names], [n[1] for n in names], uv[spread]))
        return join(made)


def plain(paint):
    return f"cab_plain {paint}"


def picture_place(name):
    """A function of how far right and up a point lies in a picture, 0 to 1, that gives its place in the sheet."""
    left, top, wide, high = PLACES[name]
    size = SCREEN_SHEET if name in ON_SCREENS else PICTURE_SHEET
    return lambda s, t: ((left + s * wide) / size, 1 - (top + (1 - t) * high) / size)


def picture_over(name, size):
    """The same for the points of a thing whose middle is the picture's: right and up of it, in metres."""
    place = picture_place(name)
    return lambda p: place(p[0] / size[0] + 0.5, p[2] / size[1] + 0.5)


def upright_face(size, before, look, uv):
    """A rectangle that looks forward."""
    x, z = size[0] / 2, size[1] / 2
    made = Parts()
    made.face([(-x, before, -z), (x, before, -z), (x, before, z), (-x, before, z)], look, (0, 1, 0), uv)
    return made.soup()


def from_solid(solid, material, paint):
    corners = np.array([[solid.points[i] for i in t[0]] for t in solid.triangles])
    normals = np.array([t[3] for t in solid.triangles])
    return Soup(corners, normals, [material] * len(corners), [paint] * len(corners))


def flat(points, material, paint, facing):
    """One flat convex face."""
    solid = Solid("face")
    solid.face(points, material, facing=facing)
    return from_solid(solid, material, paint)


def weld(corners, look):
    """The points and faces of a mesh in which corners of one paint that lie together are one. No face without area, none twice."""
    key = np.column_stack([np.round(corners.reshape(-1, 3) / GRAIN).astype(np.int64), np.repeat(look, 3)])
    _, first, ids = np.unique(key, axis=0, return_index=True, return_inverse=True)
    ids = ids.reshape(-1, 3)
    turned = np.array([np.roll(t, -int(t.argmin())) for t in ids])  # the same face starts at the same corner
    _, once = np.unique(turned, axis=0, return_index=True)
    points = corners.reshape(-1, 3)[first]
    wide = area(points[ids]) >= SLIVER
    keep = np.sort(once)
    keep = keep[wide[keep]]
    return points, ids[keep], look[keep]


def area(corners):
    return np.linalg.norm(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]), axis=1) / 2


def finish(corners, looks, target=None):
    """Welds triangles look by look, cuts them down to a number where one is given, and shades them smooth between hard edges.

    A look is a material, a paint, and the word back for the lesser side of a sheet, which stays apart from its front.
    """
    names = sorted(set(looks))
    points, faces, look = weld(corners, np.array([names.index(x) for x in looks]))
    mesh = bpy.data.meshes.new("part")
    mesh.from_pydata(points.tolist(), [], faces.tolist())
    for _ in names:
        mesh.materials.append(None)
    mesh.polygons.foreach_set("material_index", look.astype("i"))
    if target and target < len(faces):
        print("CUT from", len(faces), "to", target)
        mesh = collapse(mesh, target / len(faces))
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.set_sharp_from_angle(angle=math.radians(HARD_EDGE))
    return read(mesh, names)


def collapse(mesh, ratio):
    item = bpy.data.objects.new("part", mesh)
    bpy.context.scene.collection.objects.link(item)
    cutter = item.modifiers.new("cut", "DECIMATE")
    cutter.ratio = ratio
    made = bpy.data.meshes.new_from_object(item.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(item)
    return made


def read(mesh, names):
    """The triangles of a mesh with their normals. A corner whose normal leans away from its face gets the face's own."""
    index = np.empty(len(mesh.loops), "i")
    mesh.loops.foreach_get("vertex_index", index)
    points = np.empty(3 * len(mesh.vertices), "f")
    mesh.vertices.foreach_get("co", points)
    corners = points.reshape(-1, 3)[index].reshape(-1, 3, 3).astype(float)
    normals = np.empty(3 * len(mesh.loops), "f")
    mesh.corner_normals.foreach_get("vector", normals)
    normals = normals.reshape(-1, 3, 3).astype(float)
    slot = np.empty(len(mesh.polygons), "i")
    mesh.polygons.foreach_get("material_index", slot)
    wide = area(corners) >= SLIVER
    corners, normals, slot = corners[wide], normals[wide], slot[wide]
    face = normalised(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]))
    away = np.einsum("ij,ikj->ik", face, normals) < 0.2
    normals = np.where(away[..., None], face[:, None], normals)
    look = np.array(names)[slot]
    return Soup(corners, normals, [x.split()[0] for x in look], [x.split()[1] for x in look])


# ================================================================ DN's parts
class Cut:
    """What cab_cut.py wrote."""

    def __init__(self, path):
        self.data = dict(np.load(path))
        self.names = self.data.pop("names").tolist()

    def part(self, name, member=None, whole=None):
        """The corners of a group's triangles, or of one of its things, or of what of it is or is not kept whole, and the look of each."""
        mine = self.data["group"] == self.names.index(name)
        if member is not None:
            mine &= self.data["member"] == member
        if whole is not None:
            mine &= self.data["whole"] == whole
        rows = np.column_stack([self.data[f][mine] for f in ("picture", "colour", "alpha", "back")])
        kinds, which = np.unique(rows, axis=0, return_inverse=True)
        looks = [" ".join((*paint_of(int(k[0]), k[1:4], k[4], name), *["back"] * int(k[5]))) for k in kinds]
        return self.data["corners"][mine], np.array(looks)[which.ravel()]

    def pictured(self, name, picture):
        """Which triangles of a whole group carry one of DN's pictures."""
        return self.data["picture"][self.data["group"] == self.names.index(name)] == picture


def rounded(corners, looks, tolerance, times=2):
    """Splits the edges of a smooth shape that lie farther than a tolerance inside the curve they stand for, and moves the new points out to it.

    The curve through an edge leaves both of its ends square to the normals there. An edge is split alike on both of its sides.
    """
    for _ in range(times):
        _, ids = np.unique(np.round(corners.reshape(-1, 3) / GRAIN).astype(np.int64), axis=0, return_inverse=True)
        ids = ids.reshape(-1, 3)
        points, normals = np.zeros((ids.max() + 1, 3)), smooth_normals(corners, ids, np.char.endswith(looks, "back"))
        points[ids] = corners
        edges, which = np.unique(np.sort(np.stack([ids, np.roll(ids, -1, 1)], 2), 2).reshape(-1, 2), axis=0, return_inverse=True)
        way = points[edges[:, 1]] - points[edges[:, 0]]
        level = [way - (way * normals[e]).sum(1, keepdims=True) * normals[e] for e in edges.T]
        out = (level[0] - level[1]) / 8
        middle, split = points[edges].mean(1) + out, np.linalg.norm(out, axis=1) > tolerance
        parts = [split_triangle(c, middle[w], split[w]) for c, w in zip(corners, which.reshape(-1, 3), strict=True)]
        corners, looks = np.array([t for p in parts for t in p]), np.repeat(looks, [len(p) for p in parts])
    return corners, looks


def smooth_normals(corners, ids, back):
    """The normal of every point of a shape: that of its faces, each by its angle there. The back of a sheet hardly counts."""
    normals = np.zeros((ids.max() + 1, 3))
    face = normalised(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])) * np.where(back, 1e-6, 1.0)[:, None]
    for k in range(3):
        one, two = (normalised(corners[:, (k + i) % 3] - corners[:, k]) for i in (1, 2))
        np.add.at(normals, ids[:, k], face * np.arccos(np.clip((one * two).sum(1), -1, 1))[:, None])
    return normalised(normals)


def split_triangle(corner, middle, split):
    """The two, three or four triangles a triangle falls into when some of its edges are split; edge k runs from corner k to the next."""
    a, b, c = corner
    count = split.sum()
    if count == 0:
        return [corner]
    if count == 3:
        p, q, r = middle
        return [(a, p, r), (p, b, q), (r, q, c), (p, q, r)]
    k = next(k for k in range(3) if split[k] and (count == 1 or split[(k + 1) % 3]))
    a, b, c = np.roll(corner, -k, axis=0)
    p, q = middle[k], middle[(k + 1) % 3]
    if count == 1:
        return [(a, p, c), (p, b, c)]
    rest = [(a, p, q), (a, q, c)] if np.linalg.norm(a - q) < np.linalg.norm(c - p) else [(a, p, c), (p, q, c)]
    return [(p, b, q), *rest]


def build_chairs(cut):
    """One chair, placed seven times. Seat and back are never cut; the seat, the back's cushion and the foot ring are rounded, the post is new."""
    corners, looks = cut.part("chairs", CHAIR_CUT, whole=True)
    seat = corners[..., 2].max(1) < SEAT_TOP
    cushion = ~seat & np.array([PLAIN[CUSHION] in x for x in looks])
    soft = [finish(*rounded(corners[m], looks[m], fine)) for m, fine in ((seat, ROUND_SEAT), (cushion, ROUND_BACK))]
    shell = finish(corners[~seat & ~cushion], looks[~seat & ~cushion])
    rest, rest_looks = cut.part("chairs", CHAIR_CUT, whole=False)
    from_post = rest - [*CHAIR_MASTER, 0]
    post = (np.hypot(from_post[..., 0], from_post[..., 1]).max(1) < POST_R) & np.char.endswith(rest_looks, PLAIN["#838383"])
    post &= (rest[..., 2].min(1) > POST_Z[0]) & (rest[..., 2].max(1) < POST_Z[1])
    below = finish(rest[~post], rest_looks[~post], CUT_TO["chairs"] - len(corners))
    metal = below.material == "cab_metal"
    ring = finish(*rounded(below.corners[metal], below.looks()[metal], ROUND_RING, 1))
    master = join([*soft, shell, inside_of(shell, soft), ring, below.only(~metal), chair_post(rest[post])])
    print("CHAIR seat, cushion, shell, foot ring, all:", *map(len, (*soft, shell, ring, master)))
    master = join([master, *pegs(master)])
    return join([master.turned(turned, CHAIR_MASTER, (x, y)) for x, y, turned in CHAIRS])


def chair_post(old):
    """A round post of two sleeves about the axis of DN's, which has eight sides."""
    x, y = np.unique(old.reshape(-1, 3).round(4), axis=0)[:, :2].mean(0)
    turns = 2 * np.pi * np.arange(POST_SIDES) / POST_SIDES
    made = Parts()
    made.loft([[(x + r * math.cos(t), y + r * math.sin(t), z) for t in turns] for z, r in POST], plain(PLAIN["#838383"]), (False, False))
    return made.soup()


def inside_of(shell, before):
    """The inner side of the back's shell where it shows past the cushion: the cut dropped it as the back of its paint, and one saw through it."""
    tree = tree_of(join(before).corners)
    ways = [ray(CHAIR_FACES + side, up) for side in (-50, -25, 0, 25, 50) for up in (0, 20, 40)]
    away = np.cross(shell.corners[:, 1] - shell.corners[:, 0], shell.corners[:, 2] - shell.corners[:, 0]) @ ray(CHAIR_FACES, 0) < 0
    middle = shell.corners.mean(1, keepdims=True)
    spots = np.concatenate([middle, 0.9 * shell.corners + 0.1 * middle], axis=1)
    shows = [a and any(tree.ray_cast(s, w, 1.0)[0] is None for s in four for w in ways) for a, four in zip(away, spots, strict=True)]
    seen = shell.only(np.array(shows))
    order = [0, 2, 1]
    return Soup(seen.corners[:, order], -seen.normals[:, order], seen.material, seen.paint)


def build_phones(cut):
    parts = [cut.part("phones", m) for m in (0, 1)]
    return join([finish(lowered(corners), looks, CUT_TO["phones"]) for corners, looks in parts])


def lowered(corners):
    """Triangles with those of the devices that hung close over something let down onto it, and the clock that hid a monitor beside it."""
    corners = corners.copy()
    for low, high, drop in LOWERED:
        corners[boxed(corners, low, high), :, 2] -= drop
    clock, t = boxed(corners, *CLOCK_BOX), math.radians(CLOCK_TURN)
    turned = (corners[clock] - [*CLOCK_FROM, CLOCK_DOWN]) @ np.array([[math.cos(t), math.sin(t), 0], [-math.sin(t), math.cos(t), 0], [0, 0, 1]])
    corners[clock] = turned + [*CLOCK_TO, 0]
    return corners


def boxed(corners, low, high):
    """Which triangles lie wholly in an upright box."""
    return ((corners > np.array(low) - BOX_GRAIN) & (corners < np.array(high) + BOX_GRAIN)).all((1, 2))


def inside(corners, place, room):
    """Which triangles lie wholly in a room given in a place's own axes."""
    own = place.own(corners)
    return ((own > room[0]) & (own < room[1])).all((1, 2))


def monitor_place(name):
    middle, _, looks = MONITORS[name]
    return facing(middle, *looks)


def build_wall_desks(cut):
    """Everything on the desks along the windows. What the cut tore, what carried marks or names, and what was open behind is built anew."""
    corners, looks = cut.part("wall desks")
    corners = lowered(corners)
    room = Place((0, 0, 0), np.eye(3))
    gone = inside(corners, room, RADIO_ROOM) | inside(corners, facing(PRINTER[0], PRINTER[1]), PRINTER_ROOM)
    gone |= inside(corners, facing(RADAR_PANEL[0], *RADAR_PANEL[1]), RADAR_PANEL_ROOM)
    for name in DEEP_RADARS:
        gone |= inside(corners, monitor_place(name), RADAR_ROOM)
    stands = [from_solid(pillar("stand", x, y, STAND, low, high, "cab_plain", STAND_SIDES), "cab_plain", CONSOLE) for x, y, low, high in STANDS]
    stands += [from_solid(pillar("pole", x, y, POLE_R, DESK, high, "cab_plain", LAMP_SIDES), "cab_plain", CONSOLE) for x, y, high in POLES]
    stands += [block_under(*SPEAKER_BLOCK, 57.0)]
    stands += [foot_of(monitor_place(name), into, RADAR_FOOT) for name, into in MONITORS_ON_FEET.items()]
    stands += [foot_of(facing(SMALL_SCREENS[k][1], *SMALL_SCREENS[k][3]), (-0.055, VOICE_PANEL[0][2] + 0.01), VOICE_FOOT) for k in VOICE_ON_FEET]
    stands += [foot_of(monitor_place(name), RADAR_FOOT_HEAD, RADAR_FOOT) for name in DEEP_RADARS]
    radar, voice = radar_monitor(), voice_core()
    made = [finish(corners[~gone], looks[~gone]), *stands, build_radio(), build_printer(), build_radar_panel()]
    made += [info_keys(corners[cut.pictured("wall desks", KEY_BAR)])]
    made += [radar.placed(monitor_place(name)) for name in DEEP_RADARS]
    for kind, middle, _, looking in SMALL_SCREENS:
        if kind == "voice" and math.hypot(*middle[:2]) > 2:
            made.append(voice.placed(facing(middle, *looking)))
    return join([*made, *(small_screen(*row) for row in SMALL_SCREENS if math.hypot(*row[1][:2]) > 2)])


def info_keys(bars):
    """The keys under the information monitors, each row along the middle of its bar. DN's bars lie up to 3 degrees askew under their screens."""
    row = Parts()
    for k in range(BAR_KEYS):
        x, half = (k - (BAR_KEYS - 1) / 2) * BAR_STEP, BAR_KEY / 2
        row.face([(x + a, BEFORE, b) for a, b in ((-half, -half), (half, -half), (half, half), (-half, half))], plain(KEY_PAINT), (0, 1, 0))
    row, made = row.soup(), []
    for name in INFO_MONITORS:
        own = monitor_place(name).own(bars)
        own = np.unique(own[(np.abs(own.mean(1)) < KEY_ROOM[1][0] * 2).all(1)].reshape(-1, 3).round(5), axis=0)
        if len(own) != 4:
            raise ValueError(f"the key bar of {name} has {len(own)} corners, not four")
        left, right = own[:2].mean(0), own[2:].mean(0)  # sorted by how far right
        askew = math.degrees(math.atan2(right[2] - left[2], right[0] - left[0]))
        made.append(row.placed(facing(monitor_place(name).world(own.mean(0)), *MONITORS[name][2], askew)))
    return join(made)


def build_microwave(cut):
    """DN's handle and knob on a box with sharp edges: his are rounded by a millimetre, which draws as dashes from the eye."""
    place = facing((0, 0, 0), MICROWAVE)
    corners, looks = cut.part("microwave")
    own = place.own(corners)
    kept = np.char.startswith(looks, "cab_metal") & (own[..., 1].max(1) > MICROWAVE_KEPT)
    own = own[kept]
    own[..., 1] = np.where(own[..., 1] < MICROWAVE_KEPT, MICROWAVE_FEET, own[..., 1])
    made = Parts()
    made.box(*MICROWAVE_BODY, f"cab_metal {METAL}")
    for x0, z0, x1, z1, y, paint in MICROWAVE_FACES:
        made.face([(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)], plain(paint), (0, 1, 0))
    return join([finish(place.world(own), looks[kept]), made.soup().placed(place)])


def small_screen(kind, middle, size, looking):
    """One of the screens that share a material, before the dark one DN's device has."""
    middle = lowered(np.array([[middle] * 3], float))[0, 0]
    return upright_face(size, BEFORE, "screens " + WHITE, picture_over(kind, size)).placed(facing(middle, *looking))


def voice_core():
    """The dark inside of a voice panel, seen through its slits, and its back."""
    low, high = VOICE_PANEL
    made = Parts()
    made.box(low, high, plain(RADAR_PANEL_PAINT))
    x0, x1, z0, z1, y = low[0] - 0.001, high[0] + 0.001, low[2] - 0.001, high[2] + 0.001, low[1] - 0.0002
    made.face([(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)], plain(PLAIN["#838383"]), (0, -1, 0))
    return made.soup()


def framed(made, outer, inner, depths, bevel):
    """The frame of a screen with a bevelled front, its sides, and the dark panel that lies back in it. depths: back, front, panel."""
    (back, front, panel), look = depths, plain(made.paint)
    ring = lambda box, y, less=0.0: [
        (box[0] + less, y, box[1] + less),
        (box[2] - less, y, box[1] + less),
        (box[2] - less, y, box[3] - less),
        (box[0] + less, y, box[3] - less),
    ]
    made.loft([ring(outer, back), ring(outer, front - bevel), ring(outer, front, bevel)], look, (False, False))
    one, two, deep = ring(outer, front, bevel), ring(inner, front), ring(inner, panel)
    for i in range(4):
        j = (i + 1) % 4
        made.face([one[i], one[j], two[j], two[i]], look, (0, 1, 0))
        wall = [two[i], two[j], deep[j], deep[i]]
        made.face(wall, look, -np.mean(wall, axis=0) * (1, 0, 1))
    made.face(deep, plain(SCREEN), (0, 1, 0))


def radar_monitor():
    """A deep radar monitor, closed behind, with the box and the two fans on its back."""
    made = Parts()
    framed(made, RADAR_OUTER, RADAR_INNER, RADAR_DEPTHS, RADAR_BEVEL)
    (x0, z0, x1, z1), y = RADAR_OUTER, RADAR_DEPTHS[0]
    made.face([(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)], plain(DARK), (0, -1, 0))
    for low, high in (RADAR_UNIT, *RADAR_FANS):
        made.box(low, high, plain(DARK))
    heights, high, wide = RADAR_SLITS
    for z in heights:
        made.face([(x, y - 0.0006, z + h) for x, h in ((-wide, 0), (wide, 0), (wide, high), (-wide, high))], plain(RADAR_PANEL_PAINT), (0, -1, 0))
    x, z = RADAR_KNOB
    made.lathe((x, RADAR_DEPTHS[1], z), KNOB_RINGS_SMALL, KNOB_SIDES, plain(BLACK))
    return made.soup()


def foot_of(place, into, half):
    """The block a device stands on, from the desk to a point inside it, forward and up of its middle: DN's hang in the air."""
    x, y, top = place.world([0, *into])
    bearing = AXIS - math.degrees(math.atan2(place.ways[1][1], place.ways[1][0]))
    return block_under((x, y), half, (DESK, top), bearing)


def block_under(middle, half, heights, bearing):
    """An upright block that looks to a bearing."""
    made = Parts()
    (wide, deep), (low, high) = half, heights
    made.box((-wide, -deep, low), (wide, deep, high), plain(CONSOLE), ends=(False, True))
    return made.soup().placed(facing((*middle, 0.0), bearing))


# ================================================================ nothing floats
def joined_parts(corners):
    """The number of the part each triangle belongs to: pieces with common points, and pieces that touch or cross."""
    _, ids = np.unique(np.round(corners.reshape(-1, 3) / BOX_GRAIN * 3).astype(np.int64), axis=0, return_inverse=True)
    part = np.arange(ids.max() + 1)

    def top(i):
        while part[i] != i:
            part[i] = part[part[i]]
            i = part[i]
        return i

    ids = ids.reshape(-1, 3)
    for a, b, c in ids:
        part[top(a)] = top(b)
        part[top(b)] = top(c)
    tree = tree_of(corners)
    for one, two in tree.overlap(tree):
        part[top(ids[one, 0])] = top(ids[two, 0])
    for t, spot in ((t, s) for t, face in enumerate(corners) for s in (*face, *((face + np.roll(face, 1, 0)) / 2), face.mean(0))):
        for _, _, other, _ in tree.find_nearest_range(spot, JOINT):
            part[top(ids[t, 0])] = top(ids[other, 0])
    return np.unique([top(i) for i in ids[:, 0]], return_inverse=True)[1]


def tree_of(corners):
    return BVHTree.FromPolygons(corners.reshape(-1, 3).tolist(), np.arange(3 * len(corners)).reshape(-1, 3).tolist())


def without_crumbs(soup):
    """The triangles but for the scraps that the cut left hanging on their own."""
    part = joined_parts(soup.corners)
    return soup.only(np.bincount(part)[part] > CRUMB)


def pegs(soup):
    """A short peg from each part that touches nothing to what is nearest it, the smallest first, until all hold together."""
    part, made = joined_parts(soup.corners), []
    while part.max() > 0:
        smallest = np.bincount(part, minlength=1).argmin()
        mine = part == smallest
        faces, tree = soup.corners[mine], tree_of(soup.corners[~mine])
        spots = np.concatenate([faces.reshape(-1, 3), ((faces + np.roll(faces, 1, 1)) / 2).reshape(-1, 3), faces.mean(1)])
        hits = [tree.find_nearest(s) for s in spots]
        near = int(np.argmin([h[3] for h in hits]))
        one, two = spots[near], np.array(hits[near][0])
        part[mine] = part[~mine][hits[near][2]]
        part = np.unique(part, return_inverse=True)[1]
        made.append(peg(one, two, soup.paint[mine][0]))
    print("PEGS", len(made))
    return made


def peg(one, two, paint):
    """A square bar from one point to another and a little into what lies behind each."""
    gap = np.linalg.norm(two - one)
    half = min(PEG, 2 * gap) / 2
    made = Parts()
    made.box((-half, -half, -half), (half, gap + half, half), plain(paint))
    return made.soup().placed(along(one, two - one))


def build_office_monitors(cut):
    """The three flat office monitors: a frame, a hump with four slopes, dark strips for their slits, and a foot or an arm."""
    body = Parts()
    body.paint = PLAIN["#838383"]
    (x, z), (u, v), (back, _, _) = OFFICE_OUTER, HUMP, OFFICE_DEPTHS
    framed(body, (-x, -z, x, z), (-OFFICE_INNER[0], -OFFICE_INNER[1], *OFFICE_INNER), OFFICE_DEPTHS, OFFICE_BEVEL)
    ring = lambda wide, high, y: [(-wide, y, -high), (wide, y, -high), (wide, y, high), (-wide, y, high)]
    body.loft([ring(x, z, back), ring(u, v, HUMP_BACK)], plain(body.paint), (False, True))
    slope = lambda across: back + (HUMP_BACK - back) * (x - across) / (x - u) - 0.0006
    near, far = VENT_ACROSS
    for side in (-1, 1):
        for level in VENTS:
            strip = [(side * a, slope(a), level + h) for a, h in ((near, 0), (far, 0), (far, VENT_HIGH), (near, VENT_HIGH))]
            body.face(strip, plain(RADAR_PANEL_PAINT), (0, -1, 0))
    body, foot, arm = body.soup(), office_foot().soup(), office_arm().soup()
    return join([join([body, arm if name == ON_AN_ARM else foot]).placed(monitor_place(name)) for name in OFFICE])


def office_foot():
    made, look = Parts(), plain("#A5A6A8")
    made.box(*NECK_MOUNT, look)
    made.prism(NECK, lambda p, x: (x, p[0], p[1]), (-NECK_WIDE, NECK_WIDE), look)
    made.prism(FOOT, lambda p, z: (p[0], p[1], z), FOOT_Z, look)
    return made


def office_arm():
    """The arm that holds the monitor on its pole, which stands on the desk."""
    made, look = Parts(), plain(CONSOLE)
    made.prism(ARM_PLATE, lambda p, x: (x, p[0], p[1]), (-NECK_WIDE, NECK_WIDE), plain("#A5A6A8"))
    made.box(*ARM_JOINT, look)
    ends, turns = np.array(ARM_BAR), np.radians(np.arange(0, 181, 30))
    way = normalised(ends[0] - ends[1])
    side = np.array([-way[1], way[0]])
    round_end = lambda end, sign: [end + sign * ARM_BAR_R * (math.sin(t) * way - math.cos(t) * side) for t in turns]
    made.prism([tuple(p) for p in (*round_end(ends[0], 1), *round_end(ends[1], -1))], lambda p, z: (p[0], p[1], z), ARM_BAR_Z, look)
    circle = lambda r, z: [(POLE[0] + r * math.cos(t), POLE[1] + r * math.sin(t), z) for t in np.radians(np.arange(0, 360, 30))]
    made.loft([circle(POLE_R, z) for z in POLE_Z], look, (False, True))
    made.loft([circle(CLAMP_R, z) for z in CLAMP_Z], look)
    return made


# ================================================================ keyboards
def key(made, low, high, top, looks):
    """One key: five faces. low and high are its plan at the foot (right, forward), top its foot's height as a function of forward."""
    (x0, y0), (x1, y1) = low, high
    look, uv, rise, slope = looks
    foot = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    head = [(x0 + slope, y0 + slope), (x1 - slope, y0 + slope), (x1 - slope, y1 - slope), (x0 + slope, y1 - slope)]
    made.loft([[(x, y, top(y) - 0.001) for x, y in foot], [(x, y, top(y) + rise) for x, y in head]], look, (False, True), uv)


def radar_keys(made):
    """Eighty-four keys whose picture is laid on them from above, so that their sides show its keys' edges."""
    place, (left, wide, across, down) = picture_place("radar keys"), KEY_PHOTO
    slope = (KEY_PLATE[4][1] - KEY_PLATE[3][1]) / (KEY_PLATE[3][0] - KEY_PLATE[4][0])
    top = lambda y: KEY_PLATE[3][1] + (KEY_PLATE[3][0] - y) * slope
    for r, (far, near, photo_top, photo_foot) in enumerate(KEY_ROWS):
        photo = lambda p, far=far, near=near, high=photo_top, low=photo_foot: place(
            (left + (p[0] - KEYS_LEFT) / KEY_WIDE * wide) / across, 1 - (high + (p[1] - far) / (near - far) * (low - high)) / down
        )
        x = KEYS_LEFT
        for units in WIDE_KEYS if r == WIDE_ROW else (1.0,) * 10:
            looks = (IN_PICTURES, photo, KEY_HIGH, KEY_SLOPE)
            key(made, (x + KEY_GAP, far + KEY_GAP), (x + units * KEY_WIDE - KEY_GAP, near - KEY_GAP), top, looks)
            x += units * KEY_WIDE


def build_radar_keyboards(cut):
    """One tray with a ball, a dial and a block of keys, placed four times."""
    made, look, pale = Parts(), plain(METAL), plain(PLAIN["#838383"])
    (x0, y0, z0), (x1, y1, z1) = TRAY
    ring = lambda less, z: [(x0 + less, y0 + less, z), (x1 - less, y0 + less, z), (x1 - less, y1 - less, z), (x0 + less, y1 - less, z)]
    made.loft([ring(0, z0), ring(0, z1)], look, (False, False))
    rim, inner, floor = ring(0, z1), ring(TRAY_WALL, z1), ring(TRAY_WALL, TRAY_FLOOR)
    centre = np.mean(floor, axis=0)
    for i in range(4):
        j = (i + 1) % 4
        made.face([rim[i], rim[j], inner[j], inner[i]], look, (0, 0, 1))
        wall = [inner[i], inner[j], floor[j], floor[i]]
        made.face(wall, look, centre - np.mean(wall, axis=0))
    made.face(floor, look, (0, 0, 1))
    for outline, wide in ((BALL_PLATE, BALL_PLATE_WIDE), (KEY_PLATE, KEY_PLATE_WIDE)):
        made.prism(outline, lambda p, x: (x, p[0], p[1]), wide, pale)
    ball_and_dial(made)
    radar_keys(made)
    soup = made.soup()
    return join([soup.placed(facing(*row)) for row in RADAR_KEYBOARDS])


def ball_and_dial(made):
    x, y, z = BALL
    circle = lambda r, h: [(x + r * math.cos(t), y + r * math.sin(t), z + h) for t in 2 * np.pi * np.arange(BALL_SIDES) / BALL_SIDES]
    made.loft([circle(BALL_RIM, 0.0), circle(BALL_R + 0.001, 0.0025)], plain(BLACK), (False, False))
    angles = [math.pi / 2 * k / BALL_ROWS for k in range(BALL_ROWS)]
    made.loft([circle(BALL_R * math.cos(a), BALL_HIGH * math.sin(a)) for a in angles], plain("#2F3133"), (False, True))
    for u, v in BALL_KEYS:
        made.box((u - BALL_KEY, v - BALL_KEY, z - 0.001), (u + BALL_KEY, v + BALL_KEY, BALL_KEY_TOP), plain(BLACK), ends=(False, True))
    (v, h), turns = WHEEL, np.radians((20, 65, 115, 160))
    arc = [(v + WHEEL_R * math.cos(t), h + WHEEL_R * math.sin(t)) for t in turns]
    made.prism(arc, lambda p, u: (u, p[0], p[1]), (-WHEEL_WIDE * 2, WHEEL_WIDE * 2), plain(BLACK))


def build_flight_keyboard(cut):
    """A flat keyboard of plain keys."""
    made = Parts()
    made.prism(FLIGHT_BODY, lambda p, x: (x, p[0], p[1]), (-FLIGHT_WIDE, FLIGHT_WIDE), plain("#D3D4D1"))
    (y1, z1), (y0, z0) = FLIGHT_BODY[3:5]
    top = lambda y: z1 + (y1 - y) * (z0 - z1) / (y1 - y0)
    for middle, units in FLIGHT_ROWS:
        x = FLIGHT_LEFT
        for unit in units:
            wide = abs(unit) * FLIGHT_UNIT
            if unit > 0:
                low, high = (x + KEY_GAP, middle - FLIGHT_DEEP / 2), (x + wide - KEY_GAP, middle + FLIGHT_DEEP / 2)
                key(made, low, high, top, (plain(WHITE), None, FLIGHT_HIGH, FLIGHT_SLOPE))
            x += wide
    return made.soup().placed(facing(*FLIGHT_KEYBOARD))


def build_keyboards_and_mice(cut):
    """DN's computer keyboards and mice, with a face for the picture over each keyboard's dark top."""
    tops = [upright_face(COMPUTER_KEYS_SIZE, BEFORE / 2, IN_PICTURES, picture_over("computer keys", COMPUTER_KEYS_SIZE)) for _ in COMPUTER_KEYS]
    tops = [top.placed(facing(middle, *looking)) for top, (middle, looking) in zip(tops, COMPUTER_KEYS, strict=True)]
    return join([finish(*cut.part("keyboards and mice"), CUT_TO["keyboards and mice"] - 2 * len(tops)), *tops])


# ================================================================ panels, radio, printer
def panel(name, size, foot):
    """A flat plate with its picture, a box for every button and a round knob for every knob, about the middle of its face."""
    made, uv = Parts(), picture_over(name, size)
    (wide, high), *buttons = BUTTONS[name]
    right, up = lambda x: (x / wide - 0.5) * size[0], lambda y: (0.5 - y / high) * size[1]
    block = lambda box, y0, y1, look: made.loft([[(x, y, z) for x, z in box] for y in (y0, y1)], look, (False, True), uv)
    corners = lambda x0, z0, x1, z1: ((x0, z0), (x1, z0), (x1, z1), (x0, z1))
    block(corners(-size[0] / 2, -size[1] / 2, size[0] / 2, size[1] / 2), foot, 0.0, IN_PICTURES)
    for x0, y0, x1, y1 in buttons:
        block(corners(right(x0), up(y1), right(x1), up(y0)), -0.001, BUTTON_HIGH, IN_PICTURES)
    for x, y, r in KNOBS[name]:
        made.lathe((right(x), -0.001, up(y)), [(s, r * part) for s, part in KNOB_RINGS], KNOB_SIDES, plain(BLACK))
    return made, right, up


def build_centre_panels(cut):
    """The panels let into the slopes of the centre desk, each 4 mm over it."""
    found = []
    for name, (which, middle, size) in PANELS.items():
        normal, distance = np.array(DESK_SLOPES[which][0]), DESK_SLOPES[which][1]
        middle = np.array(middle) - (np.array(middle) @ normal - distance - OVER_DESK) * normal
        bearing, up = AXIS - math.degrees(math.atan2(normal[1], normal[0])), math.degrees(math.asin(normal[2]))
        kind = name.split()[0]
        made, right, high = panel(kind, size, PLATE_FOOT - OVER_DESK)
        soups = [made.soup()]
        if kind == "landing":
            x0, y0, x1, y1 = DIGITS
            digits = (right(x1) - right(x0), high(y0) - high(y1))
            face = upright_face(digits, BEFORE, "screens " + WHITE, picture_over("digits", digits))
            shift = np.array([(right(x0) + right(x1)) / 2, 0, (high(y0) + high(y1)) / 2])
            soups.append(Soup(face.corners + shift, face.normals, face.material, face.paint, face.uv))
        found.append(join(soups).placed(facing(middle, bearing, up)))
    return join(found)


def build_radar_panel():
    """The knob panel on bearing 193, with the box behind it."""
    middle, looking, size = RADAR_PANEL
    made, right, up = panel("radar panel", size, -RADAR_PANEL_DEEP)
    x, z = size[0] / 2, size[1] / 2
    made.face(
        [(-x, -RADAR_PANEL_DEEP, -z), (x, -RADAR_PANEL_DEEP, -z), (x, -RADAR_PANEL_DEEP, z), (-x, -RADAR_PANEL_DEEP, z)], plain(DARK), (0, -1, 0)
    )
    (x0, y0, x1, y1), high = RADAR_SLIDER
    made.box((right(x0), -0.001, up(y1)), (right(x1), high, up(y0)), plain(BLACK))
    return made.soup().placed(facing(middle, *looking))


def build_with_handles(cut, name):
    """The louvred panels, or the bins with what the cut counted among them, with the handles of the panels moved against them."""
    corners, looks = cut.part(name)
    handle = np.char.startswith(looks, "cab_metal")
    panels = [corners[~handle], *(cut.part(other)[0] for other in ("room", "louvres") if other != name)]
    tree, moved = tree_of(np.concatenate(panels)), corners[handle]
    _, ids = np.unique(np.round(moved.reshape(-1, 3) / GRAIN).astype(np.int64), axis=0, return_inverse=True)
    part = shared_parts(ids.reshape(-1, 3))
    for p in np.unique(part):
        mine = part == p
        points = moved[mine].reshape(-1, 3)
        if np.ptp(points, axis=0).max() > HANDLE_LONG:
            continue
        x, y, _ = points.mean(0)
        side = SIDE_BEARING + 360 / SIDES * round((AXIS - math.degrees(math.atan2(y, x)) - SIDE_BEARING) / (360 / SIDES))
        gaps = [hit[3] for hit in (tree.ray_cast(q, ray(side, 0), HANDLE_REACH) for q in points) if hit[0] is not None]
        print("HANDLE on bearing", round(side), "stood off by", round(min(gaps, default=0.0), 4))
        moved[mine] += (min(gaps) + HANDLE_IN if gaps else 0.0) * ray(side, 0)
    corners[handle] = moved
    return finish(corners, looks, CUT_TO[name])


def shared_parts(ids):
    """The number of the part each triangle belongs to, by the numbers of its points."""
    part = np.arange(ids.max() + 1)
    while True:
        low = part[ids].min(1)
        before = part.copy()
        np.minimum.at(part, ids.ravel(), np.repeat(low, 3))
        part = part[part]
        if (part == before).all():
            return part[ids[:, 0]]


def build_radio():
    """The orange emergency radio: its box leans on the folded handle, a pale plate on top."""
    made = Parts()
    made.box(*RADIO_SIZE, plain(ORANGE))
    top = RADIO_SIZE[1][2] + 0.0008
    (x0, y0), (x1, y1) = RADIO_PLATE
    made.face([(x0, y0, top), (x1, y0, top), (x1, y1, top), (x0, y1, top)], plain("#B9BFC2"), (0, 0, 1))
    for (low, high), paint in ((RADIO_FRONT, BLACK), (RADIO_LIP, ORANGE), (RADIO_WINDOW, "#3A3F42")):
        made.box(low, high, plain(paint))
    y = RADIO_FRONT[1][1]
    for x in RADIO_KEYS:
        for z in (0.020, 0.036):
            made.box((x - 0.006, y - 0.001, z - 0.005), (x + 0.006, y + 0.002, z + 0.005), plain("#8F9498"), ends=(True, True))
    for x, z in RADIO_KNOBS:
        made.lathe((x, y - 0.001, z), [(s, RADIO_KNOB * part) for s, part in KNOB_RINGS], KNOB_SIDES, plain(BLACK))
    place = facing(RADIO[0], *RADIO[1])
    (y, z), out = RADIO_HANDLE, RADIO_HANDLE_OUT
    joints = [place.world((side * out, y, z)) for side in (-1, 1)]
    feet = [np.array([*(j + 0.045 * ray(RADIO[1][0], 0))[:2], DESK + 0.007]) for j in joints]
    bar = tube("handle", [joints[0], feet[0], feet[1], joints[1]], 0.006, "cab_metal", 6, across=ray(RADIO[1][0], 0))
    return join([made.soup().placed(place), from_solid(bar, "cab_metal", METAL)])


def build_printer():
    """The strip printer's box with a dark front and a green window. Its chute and the holder behind it are DN's."""
    made = Parts()
    for low, high, paint in PRINTER_BOXES:
        made.box(low, high, plain(paint))
    place = facing(*PRINTER)
    middle, size = PRINTER_WINDOW
    window = upright_face(size, BEFORE, "screens " + WHITE, picture_over("printer", size))
    return join([made.soup().placed(place), window.placed(facing(place.world(middle), PRINTER[1]))])


def build_lamps(cut):
    """One spotlight, placed on the rails thirty-six times: a neck that ends in its rail, a body of two steps, a rim and a dark lens."""
    made, look = Parts(), plain(CONSOLE)
    made.lathe((0, 0, 0), LAMP_NECK, LAMP_NECK_SIDES, look, (False, False))
    made.lathe((0, 0, 0), LAMP_BODY, LAMP_SIDES, look, (False, False))
    turns = 2 * np.pi * (np.arange(LAMP_SIDES) + 0.5) / LAMP_SIDES
    r = LAMP_BODY[-1][1]
    made.face([(r * math.cos(t), 0.0, r * math.sin(t)) for t in turns], plain(LENS), (0, 1, 0))
    soup = made.soup()
    return join([soup.placed(along(row[:3], row[3:])) for row in LAMPS])


def build_centre_screens(cut):
    """The screens of the centre desk; its voice panel is closed behind like the others."""
    row = next(row for row in SMALL_SCREENS if math.hypot(*row[1][:2]) < 2)
    return join([finish(*cut.part("centre screens")), voice_core().placed(facing(row[1], *row[3])), small_screen(*row)])


def build_monitor(name):
    """The picture of one monitor: two triangles whose corners are those of its texture."""
    size = MONITORS[name][1]
    whole = lambda p: (p[0] / size[0] + 0.5, p[2] / size[1] + 0.5)
    return upright_face(size, BEFORE, f"{name} {WHITE}", whole).placed(monitor_place(name))


def build_room(cut):
    corners, looks = cut.part("room")
    corners = np.where(boxed(corners, *OUTLET)[:, None, None], corners + [0.0, 0.0, OUTLET_UP], corners)
    carpet = np.char.startswith(looks, "carpet")
    rest = finish(*halved(corners[~carpet], looks[~carpet]))
    rest.paint[(rest.looks() == plain(WHITE)) & (rest.corners[..., 1].min(1) > STAIR_FROM)] = STAIR_PAINT
    floor = [build_carpet(corners[carpet])] if carpet.any() else []  # none is seen when the winding is left as it is
    return join([rest, *floor, *close_holes()])


def halved(corners, looks):
    """Splits the long edges of desks, shelves and consoles, so that the shading has corners to lie on. Both faces at an edge split it alike."""
    low = (corners[..., 2].max(1) < LONG_TOP) & (np.hypot(*corners.mean(1)[:, :2].T) < LONG_R) & np.char.startswith(looks, "cab_plain")
    mine, names = corners[low], looks[low]
    while True:
        ends = np.roll(mine, -1, 1)
        long = np.linalg.norm(ends - mine, axis=2) > LONG_EDGE
        if not long.any():
            return np.concatenate([corners[~low], mine]), np.concatenate([looks[~low], names])
        parts = [split_triangle(c, m, w) for c, m, w in zip(mine, (mine + ends) / 2, long, strict=True)]
        mine, names = np.array([t for p in parts for t in p]), np.repeat(names, [len(p) for p in parts])


def build_carpet(corners):
    """The carpet as one level sheet, cut along a square grid."""
    points, faces, _ = weld(corners, np.zeros(len(corners), int))
    sheet = bmesh.new()
    made = [sheet.verts.new(p) for p in points.tolist()]
    for f in faces.tolist():
        sheet.faces.new([made[i] for i in f])
    bmesh.ops.dissolve_limit(sheet, angle_limit=0.01, verts=sheet.verts, edges=sheet.edges)
    for axis in (0, 1):
        normal = [float(axis == 0), float(axis == 1), 0.0]
        for step in range(-20, 21):
            every = [*sheet.verts, *sheet.edges, *sheet.faces]
            bmesh.ops.bisect_plane(sheet, geom=every, dist=GRAIN, plane_co=[step * CARPET_GRID * n for n in normal], plane_no=normal)
    on_grid = lambda e, axis: abs(e.verts[0].co[axis] - e.verts[1].co[axis]) < GRAIN and abs(e.verts[0].co[axis] / CARPET_GRID % 1 - 0.5) > 0.499
    loose = [e for e in sheet.edges if len(e.link_faces) == 2 and not on_grid(e, 0) and not on_grid(e, 1)]
    bmesh.ops.dissolve_edges(sheet, edges=loose, use_verts=False)
    straight = [v for v in sheet.verts if len(v.link_edges) == 2 and v.calc_edge_angle(math.pi) < 0.001]
    bmesh.ops.dissolve_verts(sheet, verts=straight)
    bmesh.ops.triangulate(sheet, faces=sheet.faces)
    found = np.array([[tuple(v.co) for v in f.verts] for f in sheet.faces]).reshape(-1, 3, 3)
    sheet.free()
    found = found[area(found) >= SLIVER]
    return Soup(found, np.tile([0.0, 0.0, 1.0], (len(found), 3, 1)), ["carpet"] * len(found), [WHITE] * len(found))


def close_holes():
    """Faces for the places where DN's room is open to the sky below."""
    for ((ax, ay), (bx, by), (low, high)), material, paint, facing in (
        (RIM, "cab_metal", METAL, (-1, -1, 0)),
        (STEP, "cab_plain", CONSOLE, (0, -1, 0)),
    ):
        yield flat([(ax, ay, low), (bx, by, low), (bx, by, high), (ax, ay, high)], material, paint, facing)
    yield flat(CRACK, "cab_plain", CONSOLE, (0, 0, 1))
    way, (low, high) = np.array(PARAPET_WAY), PARAPET_Z
    left = np.cross([0, 0, 1], way)
    spot = lambda along, side, z: along * way + PARAPET_SIDES[side] * left + [0, 0, z]
    cut, end = PARAPET_CUT, PARAPET_END
    yield flat([spot(cut, 0, low), spot(cut, 1, low), spot(cut, 1, high), spot(cut, 0, high)], "cab_plain", STAIR_PAINT, way)
    yield flat([spot(cut, 0, low), spot(end, 0, low), spot(end, 1, low), spot(cut, 1, low)], "wood", WHITE, (0, 0, 1))
    hole = [np.array([x, y, SINK_Z]) for x, y in SINK_HOLE]
    for i, under in enumerate(SINK_UNDER):
        one, two = hole[i], hole[(i + 1) % 4]
        inward = normalised(hole[(i + 2) % 4] - two)
        corners = [one - SINK_BEYOND * inward, two - SINK_BEYOND * inward, two + under * inward, one + under * inward]
        yield flat(corners, "laminate", WHITE, (0, 0, 1))


# ================================================================ the new sill and ceiling
def on_ring(bearing, a, z):
    """A point of a twelve-sided outline whose sides stand a from the axis."""
    off = (bearing - SIDE_BEARING + 180 / SIDES) % (360 / SIDES) - 180 / SIDES
    r, t = a / math.cos(math.radians(off)), math.radians(AXIS - bearing)
    return np.array([r * math.cos(t), r * math.sin(t), z])


def build_sill(leave_out_side):
    """One closed ring in which our posts stand. Behind the kitchen it rises to the counter's height."""
    (low, high), (inner, outer), b = SILL_Z, SILL_A, SILL_BEVEL
    foot = [(inner, low), (outer, low), (outer, high)]
    level = [*foot, (inner + b, high), (inner, high - b)]
    raised = [*foot, (KITCHEN_A, KITCHEN_TOP), (inner + b, KITCHEN_TOP), (inner, KITCHEN_TOP - b), (inner, high - b)]
    corners = [SIDE_BEARING + 180 / SIDES + 360 / SIDES * k for k in range(SIDES)]
    solid = Solid("sill")
    for one, two in pairwise([*sorted({c % 360 for c in corners} | set(KITCHEN)), corners[0] + 360]):
        middle = (one + two) / 2
        if leave_out_side and middle > 340:
            continue
        section = raised if KITCHEN[0] < middle < KITCHEN[1] else level
        for (a0, z0), (a1, z1) in pairwise([*section, section[0]]):
            face = [on_ring(one, a0, z0), on_ring(two, a0, z0), on_ring(two, a1, z1), on_ring(one, a1, z1)]
            solid.face(face, "cab_plain", facing=away_from_middle(section, (a0, z0), (a1, z1), middle))
    for bearing, side in zip(KITCHEN, (-1, 1), strict=True):
        way = on_ring(bearing + side, 1, 0) - on_ring(bearing, 1, 0)
        step = [(inner + b, high), (outer, high), (KITCHEN_A, KITCHEN_TOP), (inner + b, KITCHEN_TOP)]
        solid.face([on_ring(bearing, a, z) for a, z in step], "cab_plain", facing=way)
        step = [(inner, high - b), (inner + b, high), (inner + b, KITCHEN_TOP), (inner, KITCHEN_TOP - b)]
        solid.face([on_ring(bearing, a, z) for a, z in step], "cab_plain", facing=way)
    return from_solid(solid, "cab_plain", SILL_PAINT)


def away_from_middle(section, one, two, bearing):
    """The outward direction of the face along one edge of a section that runs anticlockwise as seen looking along falling bearings."""
    t = math.radians(AXIS - bearing)
    out, up = two[1] - one[1], one[0] - two[0]
    return np.array([out * math.cos(t), out * math.sin(t), up])


def build_ceiling(cut):
    """A level face over the room, the strip that falls from its edge to our glass head, and the rails of the lamps."""
    corners = [SIDE_BEARING + 180 / SIDES + 360 / SIDES * k for k in range(SIDES)]
    edge = [on_ring(b, CEILING_A, CEILING) for b in corners]
    foot = [on_ring(b, STRIP_A, STRIP_FOOT) for b in corners]
    made = [flat(edge, "ceiling", WHITE, (0, 0, -1))]
    for i in range(SIDES):
        j = (i + 1) % SIDES
        made.append(flat([edge[i], edge[j], foot[j], foot[i]], "cab_plain", CEILING_PAINT, (0, 0, -1)))
    for row in LAMPS:
        x, y, z = np.array(row[:3]) + (LAMP_NECK[0][0] + 0.01) * np.array(row[3:])
        hanger = Parts()
        hanger.loft([[(x + a, y + b, h) for a, b in SQUARE] for h in (z, CEILING)], plain(CONSOLE), (False, False))
        made.append(hanger.soup())
    return join([*made, finish(*cut.part("tracks"))])


# ================================================================ the whole
def build(cut, leave_out_side):
    """Every group of the cab as finished triangles, by its name, and the picture of each monitor by its own."""
    made = {"room": build_room(cut), "wall desks": build_wall_desks(cut), "chairs": build_chairs(cut), "phones": build_phones(cut)}
    makers = (build_lamps, build_office_monitors, build_flight_keyboard, build_radar_keyboards, build_centre_panels)
    made |= {name: maker(cut) for name, maker in zip(REBUILT, makers, strict=True)}
    made |= {"keyboards and mice": build_keyboards_and_mice(cut), "centre screens": build_centre_screens(cut), "microwave": build_microwave(cut)}
    made |= {name: build_with_handles(cut, name) for name in ("louvres", "bins")}
    for name in cut.names:
        if name not in made and name != "tracks":
            made[name] = finish(*cut.part(name), CUT_TO.get(name))
    made |= {name: without_crumbs(made[name]) for name in ("wall desks", "centre screens")}
    made["wall desks"] = join([made["wall desks"], *pegs(join([soup for name, soup in made.items() if name not in ("chairs", "lamps")]))])
    made |= {"sill": build_sill(leave_out_side), "ceiling": build_ceiling(cut)}
    return {name: laid(once(soup)) for name, soup in made.items()}, {name: build_monitor(name) for name in MONITORS}


def laid(soup):
    """The same triangles with the places in the tiling pictures: across and along the way each surface runs, in metres."""
    uv = soup.uv.copy()
    for material, size in TILES.items():
        mine = soup.material == material
        if not mine.any():
            continue
        corners = soup.corners[mine]
        face = normalised(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]))
        way = grain_of(corners) if material == "wood" else np.tile([0.0, 1.0, 0.0], (len(corners), 1))
        along = normalised(way - (way * face).sum(1, keepdims=True) * face)
        uv[mine] = np.stack([np.einsum("nij,nj->ni", corners, np.cross(along, face)), np.einsum("nij,nj->ni", corners, along)], 2) / size
    return Soup(soup.corners, soup.normals, soup.material, soup.paint, uv)


def grain_of(corners):
    """The way the grain runs on each face: along the longest of its edges that no other face shares, which is the edge of its board."""
    _, ids = np.unique(np.round(corners.reshape(-1, 3) / GRAIN).astype(np.int64), axis=0, return_inverse=True)
    ids = ids.reshape(-1, 3)
    _, which, count = np.unique(np.sort(np.stack([ids, np.roll(ids, -1, 1)], 2), 2).reshape(-1, 2), axis=0, return_inverse=True, return_counts=True)
    edges = np.roll(corners, -1, 1) - corners
    long = np.linalg.norm(edges, axis=2) * np.where(count[which.reshape(-1, 3)] == 1, 1000.0, 1.0)
    return normalised(edges[np.arange(len(corners)), long.argmax(1)])


def once(soup):
    """The same triangles without those that the cut has brought to the same place, by the places the file will hold."""
    held = np.round(soup.corners.astype("f4").reshape(-1, 3).astype(float) * 1e5).astype(np.int64)
    _, ids = np.unique(held, axis=0, return_inverse=True)
    turned = np.array([np.roll(t, -int(t.argmin())) for t in ids.reshape(-1, 3)])
    _, first = np.unique(turned, axis=0, return_index=True)
    first = np.sort(first)
    return soup.only(first)


def vertices(soup):
    """Corners that share place and normal are one vertex, so the file stores them once: where each comes first, and the vertex of every corner."""
    key = np.column_stack([np.round(soup.corners.reshape(-1, 3) * 1e5), np.round(soup.normals.reshape(-1, 3) * 1e3)]).astype(np.int64)
    _, first, ids = np.unique(key, axis=0, return_index=True, return_inverse=True)
    return first, ids.ravel()


def corner_shading(soup, others):
    """How open the room is before every corner, from SHADE_LEAST to 1: the soft shade in corners and under desks, which the app does not draw."""
    first, ids = vertices(soup)
    way = soup.corners.mean(1, keepdims=True) - soup.corners
    part, most = SHADE_INWARD
    way *= np.minimum(part, most / np.maximum(np.linalg.norm(way, axis=2, keepdims=True), 1e-9))
    spots = np.stack([np.bincount(ids, (soup.corners + way)[..., a].ravel()) for a in range(3)], 1) / np.bincount(ids)[:, None]
    normals = normalised(soup.normals.reshape(-1, 3)[first])
    side = normalised(np.cross(normals, np.where(np.abs(normals[:, 2:]) < 0.9, [[0.0, 0.0, 1.0]], [[1.0, 0.0, 0.0]])))
    k = (np.arange(SHADE_RAYS) + 0.5) / SHADE_RAYS  # evenly over a half ball, more of them along the normal, as light counts
    turns = math.pi * (3 - math.sqrt(5)) * np.arange(SHADE_RAYS)
    rays = np.column_stack([np.sqrt(k) * np.cos(turns), np.sqrt(k) * np.sin(turns), np.sqrt(1 - k)])
    tree = tree_of(np.concatenate([soup.corners, others]))
    free = np.empty(len(first))
    for i, (spot, frame) in enumerate(zip(spots + SHADE_LIFT * normals, np.stack([side, np.cross(normals, side), normals], 1), strict=True)):
        free[i] = sum(tree.ray_cast(spot, ray_, SHADE_REACH)[0] is None for ray_ in rays @ frame) / SHADE_RAYS
    print("SHADED", len(first), "corners, the middle one", round(float(np.median(free)), 3))
    shade = (SHADE_LEAST + (1 - SHADE_LEAST) * free)[ids].reshape(-1, 3)
    shade[np.isin(soup.material, ("screens", *MONITORS))] = 1.0
    return shade


def to_object(name, soup, shading, images):
    """One Blender object with a material slot for each material. Its vertex colour is the paint, darker by the shading of each corner."""
    mesh = bpy.data.meshes.new(name)
    n = len(soup)
    first, ids = vertices(soup)
    mesh.from_pydata(soup.corners.reshape(-1, 3)[first].tolist(), [], ids.reshape(-1, 3).tolist())
    used = [m for m in (*MATERIALS, *MONITORS) if (soup.material == m).any()]
    for m in used:
        pictures = {kind: images[picture] for kind, picture in picture_of(m).items()}
        mesh.materials.append(textures.material(m, *MATERIALS.get(m, MONITOR_MATERIAL), **pictures))
    mesh.polygons.foreach_set("material_index", [used.index(m) for m in soup.material])
    mesh.uv_layers.new(name="UVMap").data.foreach_set("uv", soup.uv.astype("f").ravel())
    paints, which = np.unique(soup.paint, return_inverse=True)
    linear = np.array([textures.to_linear(textures.rgb(p)) for p in paints])[which]
    linear[np.isin(soup.material, (*PICTURED, "screens", *MONITORS))] = 1.0
    shade = mesh.color_attributes.new(name="Shade", type="FLOAT_COLOR", domain="CORNER")
    shade.data.foreach_set("color", np.dstack([linear[:, None] * shading[..., None], np.ones((n, 3))]).astype("f").ravel())
    mesh.color_attributes.active_color = shade
    mesh.polygons.foreach_set("use_smooth", [True] * n)
    mesh.normals_split_custom_set(normalised(soup.normals).reshape(-1, 3).tolist())
    made = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(made)
    return made


# ================================================================ gates
class Probe(measure.Probe):
    """As the app draws, also where two faces lie back to back: the one turned towards the ray is met."""

    def hit(self, start, direction, reach=1000.0):
        start, direction = views.Vector(start), views.Vector(direction).normalized()
        while reach > 0:
            point, _, triangle, distance = self.tree.ray_cast(start, direction, reach)
            if point is None:
                return None
            for _, normal, other, _ in [(point, self.tree_normal(triangle), triangle, 0), *self.tree.find_nearest_range(point, 2e-5)]:
                if normal.dot(direction) < 0:
                    return np.array(point), model_name(self, other), other
            start, reach = point + direction * 1e-5, reach - distance - 1e-5
        return None

    def tree_normal(self, triangle):
        a, b, c = self.glb.corners[triangle]
        return views.Vector(np.cross(b - a, c - a))


def turn(bearing):
    return math.radians(AXIS - bearing)


def ray(bearing, up):
    """The direction of a bearing and an angle over the horizon."""
    t, e = turn(bearing), math.radians(up)
    return np.array([math.cos(e) * math.cos(t), math.cos(e) * math.sin(t), math.sin(e)])


def gate_size(report, model, groups):
    """The model's limits, and every group within its budget."""
    report.at_most("1 triangles", len(model.corners), MOST_TRIANGLES)
    report.at_most("1 bytes", model.bytes, MOST_BYTES)
    report.at_most("1 materials", len(model.materials), MOST_MATERIALS)
    report.at_most("1 images", len(model.images), MOST_IMAGES)
    report.at_most("1 longest side of an image, px", max((max(size) for size in model.images), default=0), MOST_PIXELS)
    report.near("3 triangles in the file against those built", len(model.corners), sum(groups.values()), 0)
    report.at_most("3 groups without a budget", len(set(groups) - set(BUDGET)), 0)
    for name, budget in BUDGET.items():
        more = RESERVE.get(name, 0)
        report.at_most(f"3 {name}" + (f", budget {budget} and {more} of the reserve" if more else ""), groups.get(name, 0), budget + more)


def gate_monitors(report, model, probe):
    """Fourteen pictures by name, each a mesh and a material of its own, in its place, upright, and seen from before it."""
    names = [m["name"] for m in model.materials]
    parts = [
        (n.get("name"), m.get("name"), p["material"])
        for n in model.json["nodes"]
        if "mesh" in n
        for m in [model.json["meshes"][n["mesh"]]]
        for p in m["primitives"]
    ]
    wanted = [(n, n, n) for n in MONITORS]
    found = [(node, mesh, names[material]) for node, mesh, material in parts if node != "cab" or names[material].startswith("monitor_")]
    report.near("11 monitors that are a mesh and a material of their own name", sum(found.count(row) == 1 for row in wanted), len(MONITORS), 0)
    report.at_most("11 meshes or materials that are none of the fourteen", sum(row not in wanted for row in found), 0)
    worst = np.zeros(4)
    for name in MONITORS:
        mine = model.material == (names.index(name) if name in names else -1)
        worst = np.maximum(worst, monitor_faults(model.corners[mine], model.uvs[mine], name))
    report.at_most("11 triangles of a monitor, more or fewer than two", worst[0], 0)
    report.at_most("11 middle, farthest off", worst[1], 0.01)
    report.at_most("11 wide or high, farthest off", worst[2], 0.005)
    report.at_most("11 texture corners, farthest from upright and not mirrored", worst[3], 0.001)
    met = {name: probe.hit(monitor_place(name).world((0, 0.5, 0)), -monitor_place(name).ways[1]) for name in MONITORS}
    hidden = [f"{name} behind {hit and hit[1]}" for name, hit in met.items() if not hit or hit[1] != name]
    report.at_most("11 monitors not met first from half a metre before them", len(hidden), 0)
    report.note("11 which", hidden)
    covered = {name: before_the_eye(probe, name) for name in MONITORS}
    report.at_most(f"11 rays from the eye to {LIVE_FIRST} that meet something else first", covered[LIVE_FIRST], 0)
    report.note("11 of 225 rays from the eye to each monitor that looks at it, how many meet something else first", covered)


def before_the_eye(probe, name):
    """How many of the rays from the eye to places all over a monitor meet something before it. None when it looks away."""
    place, (wide, high) = monitor_place(name), MONITORS[name][1]
    if place.own((0, 0, EYE))[1] <= 0:
        return None
    parts = np.linspace(-0.495, 0.495, 15)
    met = [probe.hit((0, 0, EYE), place.world((x * wide, BEFORE, z * high)) - (0, 0, EYE)) for x in parts for z in parts]
    return sum(hit is None or hit[1] != name for hit in met)


def monitor_faults(corners, uvs, name):
    """How far a monitor's two triangles are from what the table says: their number, middle, size and texture corners."""
    if len(corners) != 2:
        return np.array([abs(len(corners) - 2), 9, 9, 9])
    own, size = monitor_place(name).own(corners).reshape(-1, 3), np.array(MONITORS[name][1])
    low, high = own.min(0), own.max(0)
    upright = np.column_stack([own[:, 0] > 0, own[:, 2] < 0])  # a GLB counts down from the top of a picture
    return np.array([0, np.linalg.norm((low + high) / 2), np.abs((high - low)[[0, 2]] - size).max(), np.abs(uvs.reshape(-1, 2) - upright).max()])


def things():
    """What gate 13 counts: the place of each thing and, in its own axes, two corners of the box that some part of it fills."""
    level = Place((0, 0, 0), np.eye(3))
    ring = np.array(FOOT_RING_BOX[:3]) / 2
    lens = np.array([LAMP_BODY[-2][1], 0.0, LAMP_BODY[-2][1]])
    frame = [(-OFFICE_OUTER[0], HUMP_BACK, -OFFICE_OUTER[1]), (OFFICE_OUTER[0], OFFICE_DEPTHS[1], OFFICE_OUTER[1])]
    return {
        "chairs": [(Place((x, y, FOOT_RING_BOX[3]), np.eye(3)), (-ring, ring)) for x, y, _ in CHAIRS],
        "lamps": [(along(row[:3], row[3:]), (-lens, lens)) for row in LAMPS],
        "radar keyboards": [(facing(*row), (TRAY[0], (*TRAY[1][:2], BALL[2] + BALL_HIGH))) for row in RADAR_KEYBOARDS],
        "office monitors": [(monitor_place(name), frame) for name in OFFICE],
        "phones": [(level, box) for box in PHONES],
        "bins": [(level, box) for box in BINS],
    }


def gate_things(report, model):
    """Every chair, lamp, keyboard, monitor, phone and bin is there: what of the model lies wholly in its box, a little wider, fills the box."""
    for name, rows in things().items():
        off = []
        for place, box in rows:
            low, high = np.array(box)
            own = place.own(model.corners)
            mine = own[((own > low - THING_ROOM) & (own < high + THING_ROOM)).all((1, 2))].reshape(-1, 3)
            off.append(max(np.abs(mine.min(0) - low).max(), np.abs(mine.max(0) - high).max()) if len(mine) else 9.0)
        report.near(f"13 {name} within {THING_OFF} m of their places", sum(o <= THING_OFF for o in off), len(rows), 0)
        report.note(f"13 {name}, farthest off", round(float(max(off)), 4))


def gate_keys(report, model):
    """Nine squares in the paint of the keys under each information monitor, evenly apart, and nothing else there in that paint."""
    share = model.colours[..., :3] / textures.to_linear(textures.rgb(KEY_PAINT))
    pale = ((share > SHADE_LEAST - 0.01) & (share < 1.01)).all((1, 2)) & (model.material == model.material_named("cab_plain"))
    for name in INFO_MONITORS:
        faces = model.corners[pale & inside(model.corners, monitor_place(name), KEY_ROOM)]
        sides = np.sort(np.linalg.norm(np.roll(faces, -1, 1) - faces, axis=2), axis=1)
        half = (np.abs(sides - BAR_KEY * np.array([1, 1, math.sqrt(2)])) < 2e-4).all(1)
        long = np.linalg.norm(np.roll(faces, -1, 1) - faces, axis=2).argmax(1)
        middles = ((faces + np.roll(faces, -1, 1)) / 2)[np.arange(len(faces)), long][half]
        across = np.sort(monitor_place(name).own(middles)[:, 0])
        steps = np.diff(across[::2]) if len(across) else np.array([9.0])
        report.near(f"19 keys under {name}, halves of a square", int(half.sum()), 2 * BAR_KEYS, 0)
        report.at_most(f"19 {name}: other faces there in their paint", int((~half).sum()), 0)
        report.at_most(f"19 {name}: from one key to the next, farthest off", np.abs(steps - BAR_STEP).max(initial=0.0), 0.0005)


def gate_microwave(report, model):
    """Nothing on the microwave but its handle and knob is so long and thin that it breaks into dashes from the eye."""
    place, (low, high) = facing((0, 0, 0), MICROWAVE), np.array(MICROWAVE_BODY)
    mine = inside(model.corners, place, (low - 0.005, high + [0.005, 0.06, 0.005]))
    for room in MICROWAVE_HOLDS:
        mine &= ~inside(model.corners, place, room)
    faces = model.corners[mine]
    long = np.linalg.norm(np.roll(faces, -1, 1) - faces, axis=2).max(1)
    report.at_least("20 faces of the microwave but for handle and knob", len(faces), 18)
    report.at_most("20 of them longer than 0.1 m and thinner than 2 mm", int(((long > DASH_LONG) & (2 * area(faces) / long < DASH_THIN)).sum()), 0)


def gate_materials(report, model):
    report.at_most("2 double-sided materials", sum(m.get("doubleSided", False) for m in model.materials), 0)
    report.at_most("2 materials that are not opaque", sum(m.get("alphaMode", "OPAQUE") != "OPAQUE" for m in model.materials), 0)
    metallic = [m["pbrMetallicRoughness"].get("metallicFactor", 1) for m in model.materials]
    report.at_most("2 metallic, the highest", max(metallic), 0)
    report.at_most("2 required extensions", len(model.json.get("extensionsRequired", [])), 0)
    report.at_most("2 normal maps", sum("normalTexture" in m for m in model.materials), 0)
    report.note("materials", sorted(m["name"] for m in model.materials))


def gate_light(report, model):
    """Only the screens give light, at full strength, and no picture of theirs is lighter than the brief allows."""
    glowing = {m["name"]: m for m in model.materials if any(m.get("emissiveFactor", [0])) or "emissiveTexture" in m}
    report.near("12 materials that give light", len(glowing), len(MONITORS) + 1, 0)
    report.at_most("12 of them neither a monitor nor screens", len(set(glowing) - {*MONITORS, "screens"}), 0)
    report.at_most(
        "12 light without a picture, or not at factor 1",
        sum(m.get("emissiveFactor") != [1, 1, 1] or "emissiveTexture" not in m for m in glowing.values()),
        0,
    )
    images = {model.json["textures"][m["emissiveTexture"]["index"]]["source"] for m in glowing.values() if "emissiveTexture" in m}
    over = [np.round((model.picture(i).max((0, 1)) - textures.rgb(LIGHTEST)) * 255, 1).tolist() for i in sorted(images)]
    report.at_most("12 the lightest pixel over the limit, counts of 255", max(max(o) for o in over), 0.0)
    report.note("12 by image: over the limit in red, green and blue", over)


def gate_shading(report, model, paints):
    """The vertex colour is a paint times a shading from 0.60 to 1, to the half count that 8 bits leave open."""
    bare = [i for i, m in enumerate(model.materials) if m["name"] in PICTURED]  # the carpet is not there when the winding is left as it is
    shades = model.colours[np.isin(model.material, bare)]
    report.at_least("14 darkest shading where the colour is a picture's", shades.min(), SHADE_LEAST - 0.6 / 255)
    report.at_most("14 lightest shading there", shades.max(), 1.0)
    report.near("14 share of these corners that some shading darkens", (shades[..., 0] < 0.99).mean(), 0.5, 0.45)
    painted = np.isin(model.material, [model.material_named(m) for m in ("cab_plain", "cab_metal")])
    colours = np.unique(model.colours[painted].reshape(-1, 3), axis=0)[:, None]
    linear, half = np.array([textures.to_linear(textures.rgb(p)) for p in paints])[None], 0.6 / 255
    low = np.maximum(((colours - half) / linear).max(2), SHADE_LEAST)
    high = np.minimum(((colours + half) / linear).min(2), 1.0)
    report.at_most("14 colours that are no paint times a shading from 0.60 to 1", int((low > high).all(1).sum()), 0)


def words_of(value):
    """Every string in the tree of a GLB, but for what names a kind or a unit."""
    if isinstance(value, dict):
        return [w for v in value.values() for w in words_of(v)]
    return [w for v in value for w in words_of(v)] if isinstance(value, list) else [value] if isinstance(value, str) else []


def gate_words(report, model, out):
    """What is written in the GLB, in both scripts and in the manifest. The names nobody may write come from a list that stays outside the repo."""
    ours = {"cab", *MATERIALS, *MONITORS, *SCREEN_PICTURES, "SCALAR", "VEC2", "VEC3", "VEC4", "OPAQUE", "2.0", "image/png", "image/jpeg", "Scene"}
    written = words_of(model.json)
    maker = [w for w in written if w.startswith("Khronos glTF Blender I/O")]
    report.near("16 the line of the program that wrote it is Blender's", int(maker == [model.json["asset"].get("generator")]), 1, 0)
    strange = sorted(set(written) - ours - set(maker) - set(model.json.get("extensionsUsed", [])))
    report.at_most("16 words in the GLB that are not this script's", len(strange), 0)
    report.note("16 which", strange)
    names = set((out / NAMES).read_text(encoding="utf-8").split())
    report.at_least("16 names in the list", len(names), 1)
    is_name = lambda word: hashlib.sha256(word.encode()).hexdigest() in names
    here = Path(__file__).resolve()
    texts = [
        json.dumps(model.json),
        *(p.read_text(encoding="utf-8") for p in (here, here.with_name("cab_cut.py"), REPO / "scenery/KOAK/manifest.json")),
    ]
    found = [sum(map(is_name, re.findall("[a-z0-9]+", text.lower()))) for text in texts]
    report.at_most("16 names found in the GLB, cab.py, cab_cut.py and manifest.json", sum(found), 0)
    report.note("16 names found in each", found)


def gate_pictures(report, photos):
    """The pictures of DN's that were opened are the brief's seven."""
    opened = sorted(int(n) for n in photos["opened"])
    report.near(f"15 pictures opened are the brief's list (opened {opened})", int(opened == list(READ)), 1, 0)
    report.near("15 pictures kept are the same", int(sorted(int(n) for n in photos if n != "opened") == list(READ)), 1, 0)


def gate_faces(report, model):
    p = model.corners
    face = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    report.at_most("4 faces under 1e-9 square metres", int((np.linalg.norm(face, axis=1) / 2 < 1e-9).sum()), 0)
    report.at_most("4 corner normals turned against their face", int((np.einsum("ij,ikj->ik", face, model.normals) <= 0).sum()), 0)
    _, ids = np.unique(np.round(p.reshape(-1, 3) * 1e5).astype(np.int64), axis=0, return_inverse=True)
    turned = [tuple(np.roll(t, -int(t.argmin()))) for t in ids.reshape(-1, 3)]
    report.at_most("4 equal faces stored twice", len(turned) - len(set(turned)), 0)


def gate_winding(report, probe):
    """Three rays, each of which has to meet the front of the right surface."""
    for name, start, way, wanted, reads, target, off in (
        ("straight down at 2, 0", (2.0, 0, EYE), (0, 0, -1), "carpet", lambda p: p[2], 0.0, 0.005),
        ("straight up at 0, 0", (0, 0, EYE), (0, 0, 1), "ceiling", lambda p: p[2], CEILING, 0.005),
        ("outward on bearing 334", 2.0 * ray(334, 0) + [0, 0, 0.6], ray(334, 0), "cab_plain", lambda p: math.hypot(p[0], p[1]), 4.1, 0.1),
    ):
        point, met, _ = probe.hit(start, way) or (None, "nothing", None)
        report.near(f"5 {name}: meets the front of {wanted} (met {met})", int(met == wanted), 1, 0)
        report.near(f"5 {name}: where", reads(point) if point is not None else -99.0, target, off)


def model_name(probe, triangle):
    return probe.glb.materials[probe.glb.material[triangle]]["name"]


def open_ways(probe, eye, ups):
    """The bearings and angles in which nothing of the cab is met."""
    return [(b, float(u)) for b in range(360) for u in ups if probe.hit(eye, ray(b, u)) is None]


def gate_closed(report, probe):
    eye = (0, 0, EYE)
    ways = open_ways(probe, eye, -np.arange(12.2, 89.3, 1.0))
    for x, y in ((1.5, 0), (-1.5, 0), (0, 1.5), (0, -1.5)):
        ways += [(x, y, *w) for w in open_ways(probe, (x, y, EYE), -np.arange(19.0, 90.0, 1.0))]
    report.at_most("6 closed downward: rays that leave the cab", len(ways), 0)
    if ways:
        report.note("6 where, first forty", ways[:40])
    met = [(b, float(u)) for b in range(360) for u in np.arange(-4.5, 15.1, 0.5) if probe.hit(eye, ray(b, u))]
    report.at_most("7 free outward: rays that meet the cab", len(met), 0)
    if met:
        report.note("7 where, first forty", met[:40])
    ways = open_ways(probe, eye, np.arange(17.0, 90.0, 1.0))
    report.at_most("8 closed upward: rays that leave the cab", len(ways), 0)
    low = min(probe.hit(eye, ray(b, u))[0][2] for b in range(0, 360, 5) for u in range(17, 90) if (b, float(u)) not in ways)
    report.at_least("8 lowest point met upward, Z: nothing but ceiling, strip, rails and lamps", low, 3.1)


def gate_place(report, model):
    """Every corner inside our tower."""
    p = model.corners.reshape(-1, 3)
    off = (AXIS - np.degrees(np.arctan2(p[:, 1], p[:, 0])) - SIDE_BEARING + 180 / SIDES) % (360 / SIDES) - 180 / SIDES
    a, z = np.hypot(p[:, 0], p[:, 1]) * np.cos(np.radians(off)), p[:, 2]
    foot, wide = GLASS_FOOT
    report.at_most("9 half width up to Z 0.81", a[z <= foot + 1e-4].max(), WALL_A + 1e-4)
    glass = (z > foot + 1e-4) & (z <= GLASS_HEAD + 1e-4)
    room = wide + GLASS_LEAN * (z[glass] - foot) - a[glass]
    report.at_least("9 nearest to our glass", room.min(), GLASS_CLEAR - 1e-4)
    if room.min() < GLASS_CLEAR:
        report.note("9 where", np.round(p[glass][np.argsort(room)[:12]], 3).tolist())
    ring = (np.abs(z - SILL_Z[1]) < 1e-4) & (a > 4.2)
    report.near("9 the sill's outer edge, half width", a[ring].max() if ring.any() else 0, SILL_A[1], 0.005)
    lid = model.corners[model.material == model.material_named("ceiling")][..., 2]
    report.near("9 ceiling, lowest", lid.min(), CEILING, 0.005)
    report.near("9 ceiling, highest", lid.max(), CEILING, 0.005)
    report.at_most("9 highest point", z.max(), TOP)
    report.note("lowest and highest corner", [np.round(p.min(0), 3).tolist(), np.round(p.max(0), 3).tolist()])


def gate_sight(report, probe):
    """How far down the controller sees over the sill in the middle of a side without furniture."""
    for k in (2, 5, 9, 10, 11):
        b, down = SIDE_BEARING + 30 * k, 5.0
        while down < 20 and probe.hit((0, 0, EYE), ray(b, -down)) is None:
            down += 0.01
        report.near(f"10 lowest free ray on bearing {b:.0f}, degrees down", down - 0.01, 12.05, 0.15)


def write_images(model, out):
    """Still 13: every image of the GLB as it lies in it."""
    for i, image in enumerate(model.json.get("images", [])):
        kind = {"image/jpeg": "jpg", "image/png": "png"}[image["mimeType"]]
        (out / f"13_{image['name']}.{kind}").write_bytes(model._view(model.json["images"][i]["bufferView"]))


def same_in_any_order(whole):
    """How many manifests come out when the airport's models are installed in every order, each with the settings its own script gives."""
    settings = {"tower": {"cameraPosition": whole["cameraPosition"]}, "cab": {"version": VERSION, "author": AUTHOR}}
    found = set()
    with tempfile.TemporaryDirectory() as place:
        model = Path(place) / "any.glb"
        model.write_bytes(b"")
        for k, order in enumerate(permutations(whole["models"])):
            for entry in order:
                manifest.install(Path(place) / str(k), "KOAK", model, entry, **settings.get(entry["id"], {"version": OTHERS_VERSION}))
            found.add((Path(place) / str(k) / "manifest.json").read_bytes())
    return found


def install(path, report):
    """Gate 17: puts the cab into the airport's folder, and holds the manifest and every other file there against what the brief asks for."""
    folder = REPO / "scenery" / "KOAK"
    digests = lambda: {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in folder.iterdir() if p.name != "manifest.json"}
    before = digests()
    manifest.install(folder, "KOAK", path, ENTRY, version=VERSION, author=AUTHOR)
    after, written = digests(), (folder / "manifest.json").read_bytes()
    whole = json.loads(written)
    report.near("17 the first two models are tower and cab", int([m["id"] for m in whole["models"][:2]] == ["tower", "cab"]), 1, 0)
    report.near("17 the cab's entry is the brief's", int(whole["models"][1] == ENTRY), 1, 0)
    report.near(f"17 version {VERSION} and author", int((whole["version"], whole["author"]) == (VERSION, AUTHOR)), 1, 0)
    camera = whole["cameraPosition"]
    report.near("17 the camera's height above the ground", camera["heightAboveGround"], CARPET_HEIGHT + EYE, 1e-6)
    report.near("17 its height above the field, until the ground is known", camera["height"], 69.0, 0)
    others = {name: found for name, found in after.items() if name != ENTRY["modelFile"]}
    report.at_most("17 other files that changed", len(set(others.items()) ^ {i for i in before.items() if i[0] != ENTRY["modelFile"]}), 0)
    report.near("17 the installed cab is the measured one", int(after["cab.glb"] == hashlib.sha256(path.read_bytes()).hexdigest()), 1, 0)
    orders = same_in_any_order(whole)
    report.near("17 the same manifest whichever model is installed first", int(orders == {written}), 1, 0)
    print("INSTALLED", whole["version"], [m["id"] for m in whole["models"]])


def measure_cab(path, out):
    model = glb.Glb(path)
    report, probe = measure.Report(), Probe(model)
    groups, paints = (json.loads((out / name).read_text(encoding="utf-8")) for name in ("cab_groups.json", "cab_paints.json"))
    write_images(model, out)
    gate_size(report, model, groups)
    gate_materials(report, model)
    gate_faces(report, model)
    gate_winding(report, probe)
    gate_closed(report, probe)
    gate_place(report, model)
    gate_sight(report, probe)
    gate_monitors(report, model, probe)
    gate_things(report, model)
    gate_keys(report, model)
    gate_microwave(report, model)
    gate_light(report, model)
    gate_shading(report, model, paints)
    gate_pictures(report, np.load(out / "cab-photos.npz"))
    gate_words(report, model, out)
    report.write(out / "cab_measures.json")
    return report


# ================================================================ stills
NOON, LOW = (views.turn_of(180, AXIS), 50), (views.turn_of(255, AXIS), 6)
FROM_EYE = {"eye": (0, 0, EYE), "light": NOON}
# The app lights every surface from the sky alike, whatever stands before it: its colour times one factor. Only the sun throws shadows, and nothing
# lights anything else. The screens shine by day too. The stills do the same (C), with factors set by the brief's table of L*.
DAY_LIGHT, NIGHT_LIGHT = 0.55, 0.05
APART = 1e-4  # metres: Cycles goes through both of two faces back to back, so for the stills each stands so far off its sheet


def seen(bearing, pitch, wide, size=(1600, 900), **more):
    return FROM_EYE | {"yaw": views.turn_of(bearing, AXIS), "pitch": pitch, "view": wide, "size": size} | more


def outside(bearing, distance, up, **more):
    """From outside, through where our glass stands."""
    eye = distance * ray(bearing, 0) + [0, 0, up]
    return {
        "eye": eye,
        "target": (0, 0, 1.9),
        "view": 2 * math.degrees(math.atan(7.0 / distance)),
        "size": (1500, 800),
        "light": NOON,
    } | more


def close(eye, target, wide, size=(1300, 1000)):
    return FROM_EYE | {"eye": eye, "target": target, "view": wide, "size": size}


VIEWS = {
    "01_opens_day": seen(160.7, -4, 60),
    "01_opens_low": seen(160.7, -4, 60, light=LOW),
    "01_opens_night": seen(160.7, -4, 60, night=True),
    "02_desk_day": seen(160.7, -27, 60),
    "02_desk_night": seen(160.7, -27, 60, night=True),
    "06_chair": close((1.42, -0.48, 1.26), (2.62, -0.89, 0.5), 55, (1000, 1000)),
    "07_radar_desk": close((2.10, -0.68, 1.76), (3.55, -1.15, 0.8), 75),
    "08_centre_desk": close((0.14, -0.89, 1.96), (0.11, 0.59, 0.56), 75),
    "09_kitchen": close((-0.97, 0.71, 1.86), (-3.0, 2.4, 0.76), 80),
    "10_rim": close((2.08, 0.72, 1.76), (3.54, 1.23, 0.81), 75),
    "12_plan": FROM_EYE | {"eye": (0, 0, 2.7), "yaw": 0, "pitch": -90, "flat": 9.6, "size": (2000, 2000)},
}
VIEWS |= {f"{name}_night": VIEWS[name] | {"night": True} for name in ("07_radar_desk", "08_centre_desk")}
VIEWS |= {f"03_turn_{(4 + 30 * k):03d}": seen(4 + 30 * k, -12, 62, (1200, 800)) for k in range(12)}
VIEWS |= {f"04_down_{b:03d}": seen(b, -50, 80, (1200, 900)) for b in (0, 90, 180, 270)}
VIEWS |= {f"05_up_{b:03d}": seen(b, 30, 80, (1200, 900)) for b in (100, 280)}
VIEWS |= {f"11_outside_{b:03d}": outside(b, 40.0, EYE) for b in (20, 110, 200, 290)}
VIEWS |= {f"11_outside_{b:03d}_night": outside(b, 40.0, EYE, night=True) for b in (20, 200)}
VIEWS |= {"11_outside_far": outside(200, 300.0, 50.0 - CARPET_HEIGHT)}


def take_glass_out():
    """Makes our tower's opaque cab glass clear. The app shows the tower's own clear panes instead, which would hide more of the cab here."""
    made = bpy.data.materials["cab_glass"]
    clear = made.node_tree.nodes.new("ShaderNodeBsdfTransparent")
    end = next(n for n in made.node_tree.nodes if n.type == "OUTPUT_MATERIAL")
    made.node_tree.links.new(clear.outputs["BSDF"], end.inputs["Surface"])


def light_as_the_app_does():
    """Gives every surface a light of its own in its colour, for the light of the sky, and hands these lights back. Only the sun lights besides."""
    found = []
    for made in bpy.data.materials:
        tree = made.node_tree
        surface = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
        sky, both = tree.nodes.new("ShaderNodeEmission"), tree.nodes.new("ShaderNodeAddShader")
        colour = surface.inputs["Base Color"]
        if colour.is_linked:
            tree.links.new(colour.links[0].from_socket, sky.inputs["Color"])
        else:
            sky.inputs["Color"].default_value = colour.default_value
        ends = [link.to_socket for link in surface.outputs["BSDF"].links]
        tree.links.new(surface.outputs["BSDF"], both.inputs[0])
        tree.links.new(sky.outputs["Emission"], both.inputs[1])
        for end in ends:
            tree.links.new(both.outputs["Shader"], end)
        found.append(sky)
    bpy.context.scene.cycles.diffuse_bounces = bpy.context.scene.cycles.glossy_bounces = 0
    return found


def hide_sky_from_all_but_the_eye():
    tree = bpy.context.scene.world.node_tree
    background = next(n for n in tree.nodes if n.type == "BACKGROUND")
    path, times = tree.nodes.new("ShaderNodeLightPath"), tree.nodes.new("ShaderNodeMath")
    times.operation = "MULTIPLY"
    tree.links.new(path.outputs["Is Camera Ray"], times.inputs[0])
    times.inputs[1].default_value = background.inputs["Strength"].default_value
    tree.links.new(times.outputs["Value"], background.inputs["Strength"])


def still(path, view, skies):
    night = view.get("night", False)
    views.light(*view["light"], night)
    hide_sky_from_all_but_the_eye()
    for sky in skies:
        sky.inputs["Strength"].default_value = NIGHT_LIGHT if night else DAY_LIGHT
    views.camera(view["eye"], view.get("target"), view.get("view", 60), view.get("yaw"), view.get("pitch"), flat_width=view.get("flat"))
    views.shoot(path, *view["size"])


def render(path, out, wanted):
    """The cab with our tower round it, both as the app draws them."""
    views.clear_scene()
    views.load(REPO / "scenery" / "KOAK" / "tower.glb")
    bpy.data.objects.remove(bpy.data.objects["cab_glass_clear"])
    tower = views.Matrix.Translation((0, 0, -CARPET_HEIGHT)) @ views.Matrix.Rotation(math.radians(views.turn_of(TOWER_AXIS, AXIS)), 4, "Z")
    for item in [o for o in bpy.data.objects if o.parent is None]:
        item.matrix_world = tower @ item.matrix_world
    before = set(bpy.data.objects)
    views.load(path)
    for item in set(bpy.data.objects) - before:
        points = np.empty(3 * len(item.data.vertices), "f")
        item.data.vertices.foreach_get("co", points)
        ways = np.zeros((len(item.data.vertices), 3))
        for face in item.data.polygons:
            ways[list(face.vertices)] += face.normal
        item.data.vertices.foreach_set("co", points + APART * normalised(ways).ravel().astype("f"))
    for made in bpy.data.materials:
        if made.name in ("screens", *MONITORS):
            del made["glow"]  # which would turn their light off by day
    views.ground(height=-CARPET_HEIGHT)
    views.settings(samples=128)
    skies = light_as_the_app_does()
    named = list(VIEWS) if "all" in wanted else [v for v in VIEWS if any(v.startswith(w) for w in wanted)]
    for name in sorted(named, key=lambda v: v.startswith("11_")):
        if name.startswith("11_"):
            take_glass_out()
        still(out / f"{name}.png", VIEWS[name], skies)


def write_model(cab, monitors, out):
    """Paints, shades and exports the cab and its monitors."""
    paints = sorted(set(cab.paint[np.isin(cab.material, ("cab_plain", "cab_metal"))].tolist()))
    (out / "cab_paints.json").write_text(json.dumps(paints), encoding="utf-8")
    images = draw_all(dict(np.load(out / "cab-photos.npz")))
    made = [to_object("cab", cab, corner_shading(cab, join(monitors.values()).corners), images)]
    made += [to_object(name, soup, np.ones((len(soup), 3)), images) for name, soup in monitors.items()]
    glb.export(made, out / "cab.glb")
    glb.slim(out / "cab.glb", plain=("cab_plain", "cab_metal"))


def make(wanted, out):
    """Builds the cab from what cab_cut.py left, wrong on purpose where a gate is to be proved, and exports it."""
    views.clear_scene()
    groups, monitors = build(Cut(out / "cab-cut.npz"), wanted.leave_out_sill_side)
    if wanted.leave_out_a_lamp:
        lamps = groups["lamps"]
        groups["lamps"] = lamps.only(slice(len(lamps) // len(LAMPS), None))
    if wanted.share_a_monitor_material:
        one, two = list(monitors)[:2]
        monitors[one].material = monitors[two].material
    count = {name: len(soup) for name, soup in groups.items()} | {"monitors": sum(map(len, monitors.values()))}
    (out / "cab_groups.json").write_text(json.dumps(count, indent=1), encoding="utf-8")
    write_model(join(groups.values()), monitors, out)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--views", default="")
    parser.add_argument("--install", action="store_true", help="also copy the GLB into the mod folder and put its entry in manifest.json")
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLB already in --out")
    parser.add_argument("--draft", action="store_true", help="end well though a gate fails")
    parser.add_argument("--leave-out-sill-side", action="store_true", help="only to prove the gate that nothing is open downward: it must then fail")
    parser.add_argument("--share-a-monitor-material", action="store_true", help="only to prove the gate of the monitors: it must then fail")
    parser.add_argument("--leave-out-a-lamp", action="store_true", help="only to prove the gate that counts the things: it must then fail")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    out = wanted.out.resolve()
    path = out / "cab.glb"
    if not wanted.no_build:
        make(wanted, out)
    report = measure_cab(path, out)
    if wanted.views:
        render(path, out, wanted.views.split(","))
    if wanted.install:
        if report.failed:
            raise SystemExit("not installed: a gate failed")
        install(path, report)
        report.write(out / "cab_measures.json")
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
