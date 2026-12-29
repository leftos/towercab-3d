"""Builds KMRY's tower cab from what cab_cut.py left of DN's: tower cab by DN, cut, repainted and fitted into the measured tower.

Run it through scripts/scenery/blender-job.ps1, after cab_cut.py has written cab-cut.npz to the same --out, and with cab-names.txt laid beside it.
The numbers are the brief's, docs/modelling/briefs/kmry-cab.md: D is measured on DN's file, T is our tower's, W is worked out from the two, C is
chosen there.
Cab coordinates are metres, Z up from the carpet, with the origin on the cab's axis and +X on compass bearing 292.6.

Built here: board, sill, casings, ceiling, chairs, what closes the room, and every device in the tables below, with what it stands on. All else is
DN's, cut and moved. Drawn here: every screen, the papers, the wood, carpet and ceiling. The panels carry the photos of DN's that cab_cut.py kept.

--no-build --install puts the measured GLB into scenery/KMRY, after tower.py has put the tower there.
"""

import argparse
import json
import math
import struct
import sys
from dataclasses import replace
from itertools import pairwise
from pathlib import Path

import numpy as np

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
from common import glb, measure, textures, views
from common.cab_devices import (
    BALL,
    BALL_HIGH,
    HUMP_BACK,
    IN_PICTURES,
    KEY_ROWS,
    LAMP_BODY,
    OFFICE_DEPTHS,
    OFFICE_INNER,
    OFFICE_OUTER,
    RADAR_DEPTHS,
    RADAR_OUTER,
    RADAR_PANEL_PAINT,
    RADIO_LIP,
    RADIO_SIZE,
    TRAY,
    WIDE_KEYS,
    WIDE_ROW,
    Chair,
    DevicePaints,
    Front,
    KeyPicture,
    OfficeShape,
    RadarKeyboards,
    build_chairs,
    build_flight_keyboard,
    build_keyboards_and_mice,
    build_lamps,
    build_office_monitors,
    build_radar_keyboards,
    build_radio,
    chair_collars,
    foot_of,
    framed,
    panel,
    radar_monitor,
    small_screen,
)
from common.cab_gates import (
    Glass,
    Limits,
    Mod,
    Openings,
    Probe,
    Room,
    Stage,
    close,
    from_eye,
    gate_closed,
    gate_faces,
    gate_light,
    gate_materials,
    gate_monitors,
    gate_pictures,
    gate_place,
    gate_shading,
    gate_sight,
    gate_size,
    gate_things,
    gate_winding,
    gate_words,
    install,
    open_ways,
    outside,
    render,
    seen,
    write_images,
)
from common.cab_parts import (
    CARPET_GRID,
    SILL_PIECE,
    Cut,
    Frame,
    Paintwork,
    Parts,
    Place,
    Soup,
    along,
    area,
    boxed,
    build_carpet,
    ceiling_and_strip,
    corner_shading,
    facing,
    finish,
    flat,
    half_widths,
    halved,
    held,
    inside,
    join,
    laid,
    once,
    outline,
    pegs,
    plain,
    ray,
    sill_ring,
    to_hex,
    to_object,
    upright_face,
)
from common.cab_screens import (
    Sheet,
    Sheets,
    TilePaints,
    build_monitor,
    draw_all,
    draw_desk,
    draw_info,
    draw_lights,
    draw_pictures,
    draw_radar,
    draw_screens,
    draw_tiles,
    draw_visual_range,
    monitor_place,
    picture_over,
    waves,
)
from common.mesh import normalised

# ================================================================ place
AXIS = 292.6  # bearing of +X (C)
EYE = 1.76  # 18.10 m above the ground (T)
CARPET_HEIGHT = 16.34  # above the tower's ground (C)
TOWER_AXIS, TOWER_OFF = 112.6, 0.85  # bearing of the tower model's own +X, and how far along its own +Y the cab's axis stands from its origin (T)
# Bearings of the middles of our tower's sides, long and short in turn, and how much farther from the axis than the first each stands (T).
SIDES, FARTHER = tuple(22.6 + 45 * k for k in range(8)), (0.0, 0.35) * 4
FRAME = Frame(AXIS, (0, 0, EYE), CARPET_HEIGHT, SIDES, FARTHER)

# ================================================================ our tower round it (T)
GLASS = Glass(foot=(1.16, 3.30), lean=0.256, head=3.31)

# ================================================================ board, sill, casings and ceiling (brief, "Refitting")
# Levels hold metres from the axis to a long side and to a short one, and the height.
BOARD, BOARD_ROWS = (3.24, 3.59), (-0.86, 0.0, 0.764, 1.14)  # the board, and the heights at which it is cut for its shading: the desks' among them
BEVEL = 0.005  # of the sill's inner top edge
SILL = ((3.17, 3.52, 1.14), (3.285, 3.635, 1.14), (3.285, 3.635, 1.18), (3.17, 3.52, 1.18))
SILL_EDGE = 2  # which of these is its outer edge, close to our glass
# The box round each of our posts under the sill: metres from the axis to its inner face, how wide it is, and where it ends, behind the board (C).
# Under the glass a corner's post leans in its own plane, its foot toward the short side: by so much for each metre under this height (T).
CORNER_CASING, MIDDLE_CASING = (3.60, 0.19, 3.72), (3.14, 0.14, 3.26)
POST_LEAN, POST_UPRIGHT = 0.038, 1.32
CASING_PAST = 0.002  # so far behind the board its sides end
# The inner edges of a post from its foot to our glass: metres from the axis, and to the side at these two heights, toward the short side (T).
POST_Z = (-0.21, 1.32)
CORNER_POST, MIDDLE_POST = ((3.624, (0.130, 0.072)), (3.625, (-0.016, -0.074))), ((3.175, (0.049, 0.049)), (3.175, (-0.049, -0.049)))
CEILING, STRIP_FOOT = (3.20, 3.55, 3.35), (3.835, 4.185, 3.305)  # the edge of the ceiling, and where the strip that falls from it ends
TOP = 3.36  # nothing of the cab is higher
ROOM = Room(wall=3.29, sill=(SILL[SILL_EDGE][2], SILL[SILL_EDGE][0]), ceiling=CEILING[2], top=TOP)
CORD, CORD_THICK, CORD_SIDES = (2.00, -1.26, 3.30), 0.010, 6  # of the light gun: its foot; up to the ceiling

# ================================================================ the mod folder (brief, "Place")
# The cab's axis stands TOWER_OFF from the tower's origin. Six places after the point are 5 cm coarse, and a post then shows beside its casing.
VERSION, OTHERS_VERSION = "1.1.0", "1.0.0"  # with the cab, and what the airport's other scripts leave: they name none
AUTHOR = "TowerCab 3D. Tower cab by DN"
ENTRY = {
    "id": "cab",
    "role": "cab",
    "author": "DN",
    "modelFile": "cab.glb",
    "scale": 1,
    "position": {"lat": 36.58746607, "lon": -121.85312435, "height": CARPET_HEIGHT, "rotation": AXIS},
}
MOD = Mod(REPO / "scenery" / "KMRY", "KMRY", ENTRY, VERSION, OTHERS_VERSION, AUTHOR, camera_height=-7.4)

# ================================================================ what the eye sees (brief, gates 5 to 8, 10 and 21)
OPENINGS = Openings(
    down=10.2, down_beside=20.0, free=(-4.0, 17.6), up=22.2, lowest=2.85, beside=((1.5, 0), (-1.5, 0), (0, 1.5), (0, -1.5)), bearings=((0, 359),)
)
FIELD, FIELD_FREE = (296, 236), (-8.4, -4.0)  # on these bearings, through north, nothing stands over the first angle either
LONG_BARE, SHORT_BARE = (0, 2, 4), (1, 3)  # sides over whose middle one sees down to the sill, by their number in SIDES
LONG_FREE, SHORT_FREE = 10.0, 9.1  # how far down there, degrees
CORNERS_BARE, CORNER_FREE = (52.2, 142.2), 8.7  # and at two corners, which gate_sight cannot ask
FRONT_22 = 2.630  # metres from the axis to the fronts under the desk on bearing 22.6 (D)
CASING_LEVEL, CASING_REACH = 1.10, 0.01  # height of the rays that look for the casings, and how far behind its place one may be met
COVERED, COVERED_FROM = (52.2, 263.1, 292.6), 0.02  # bearings of the casings behind two chairs and a monitor: there the ray starts so close before
POST_EYES = ((0, 0, EYE), (1.5, 0, EYE), (-1.5, 0, EYE), (0, 1.5, EYE), (0, -1.5, EYE), (0.1, 1.3, 1.8), (-0.6, 1.0, 1.8), (1.5, 1.5, EYE))

# ================================================================ holes in DN's room (D)
# The end of the partition over the sill, seen from outside: Y and Z of its corners, on the board's line, a little into the sill.
PARTITION_END = ((0.302, 1.175), (0.695, 1.175), (0.394, 1.522), (0.302, 1.522))
# White faces as thin as a hair in the round corner of the raised desk's top, and where the console's end stands on the parapet's cap: two corners of
# the box of each. They get the wood round them.
WHITE_HAIRS = ((1.180, 0.295, 1.066), (1.315, 0.425, 1.072)), ((-3.220, 0.472, 0.762), (-2.725, 0.477, 0.767))
# The strip pockets let into the slope of bearing 67.6: two of their dividers have an upright black face in the plane of the wooden one, which goes.
POCKETS = (-2.29, -2.61, 0.66), (-2.09, -2.38, 0.88)
# The wooden caps of the two parapets that run out from the wall at the stair, by two corners of the box of each. Their grain runs along X.
CAPS = ((-3.250, 0.473, 0.760), (-1.950, 0.565, 0.770)), ((-2.550, 1.445, 0.760), (-2.040, 1.520, 0.770))
# The counter is open at the stair: the line of its edge in the plan, from the stair's parapet to the board, and its height.
COUNTER_EDGE, COUNTER_TOP = ((-1.705, 2.530), (-1.533, 2.528), (-1.720, 3.240)), 0.764

# ================================================================ the chairs: middle of the foot ring, floor, bearing the sitter faces (D)
CHAIRS = (
    (-0.399, 1.780, 0.0, 15.7),
    (-0.723, 1.216, 0.0, 225.1),
    (2.578, 1.762, 0.135, 60.5),
    (1.262, -1.242, 0.0, 345.5),
    (-0.969, -1.743, 0.0, 30.5),
)
MASTER, BLUE = 3, 4  # which of them is cut, and which has a blue seat and cushion
FOOT_RING_BOX = (0.511, 0.511, 0.022, 0.233)  # its length, breadth and height, and the height of its middle over the floor
# For the shading long edges are halved. Metres: up to which height, how far out (C).
LONG_LOW, LONG_WALLS = 1.60, 4.0
# Every plane of the wood and of the stair's walls from so many square metres on, whose faces lie so near to it and so square, is cut along a square
# grid in place of the author's fans of long triangles: the slopes of the consoles in steps of the first size, metres, all else of the second (C).
SLOPE_GRID, PLANE_GRID, PLANE_LEAST, PLANE_OFF, PLANE_SQUARE = 0.07, 0.21, 0.10, 0.0006, 0.99995
CLIPBOARD_GRID = 0.06  # the same for the clipboard's face (C)
SLOPING, LEVEL, UPRIGHT = 0.5, 0.999, 0.01  # how far up a face looks that is no front any more, one that lies level, and at most an upright one
# Groups that lie flat on the wood or touch it with little: the wood is shaded as if they were not there, or their edges would draw wedges (C).
FLAT = (
    *("knob units", "radar knob panel", "runway lights panel", "lights screen", "recorders", "dials", "visual range", "jack panels", "papers"),
    *("clipboard", "keyboards and mice", "radar keyboards", "flight data keyboard", "telephone", "pale handset", "small things"),
)
NEEDLE = 5e-5  # metres: a narrower triangle draws nothing, and Blender loses its normals on the way out (C)
# ================================================================ triangles (brief): budget of each group, and what it is cut to
BUDGET = {
    "chairs": 46_500,
    "office monitors": 2_700,
    "radar monitors": 1_600,
    "flight data screen": 100,
    "flight data keyboard": 900,
    "radar keyboards": 2_100,
    "keyboards and mice": 1_400,
    "voice panels": 800,
    "knob units": 1_600,
    "radar knob panel": 700,
    "runway lights panel": 900,
    "lights screen": 100,
    "information screen": 400,
    "recorders": 1_000,
    "dials": 2_500,
    "visual range": 500,
    "pale handset": 900,
    "black handset": 1_600,
    "telephone": 4_000,
    "orange radios": 1_000,
    "strip printers": 1_000,
    "strip holders": 300,
    "copier": 600,
    "sink": 3_000,
    "extinguisher": 900,
    "clipboard": 300,
    "small things": 450,
    "papers": 14,
    "jack panels": 600,
    "light gun": 150,
    "room": 8_000,
    "lamps": 650,
    "sill": 700,
    "ceiling": 100,
    "monitors": 16,
}
LIMITS = Limits(triangles=145_000, bytes=8_500_000, materials=15, images=10, pixels=1024, budget=BUDGET, reserve={})
CUT_TO = {  # each one thing
    "chairs": 7_290,  # seat and back count with the number they had before they were rounded
    "telephone": 4_000,
    "pale handset": 900,
    "black handset": 1_600,  # with the unit beside it
    "keyboards and mice": 1_400,
    "sink": 3_000,
    "extinguisher": 900,
}

# ================================================================ paint
MATERIALS = {  # base colour and roughness (brief)
    "cab_plain": ("#FFFFFF", 0.80),
    "cab_metal": ("#FFFFFF", 0.45),
    "carpet": ("#FFFFFF", 0.95),
    "wood": ("#FFFFFF", 0.60),
    "ceiling": ("#FFFFFF", 0.95),
    "pictures": ("#FFFFFF", 0.60),
    "screens": ("#14191C", 0.80),
}
WHITE, DARK, METAL, SCREEN, SINK = "#D9DAD8", "#2A2C2E", "#9A9C9E", "#14191C", "#B4B6B7"
CONSOLE, HOUSING, PALE, BLACK, ORANGE = "#6A6C6E", "#838486", "#9EA3A6", "#232426", "#C8622A"
WOOD, EDGE, STAIR, STAIR_FLOOR = "#70533D", "#6E4A38", "#9CA9B5", "#17191B"
CARPET, CEILING_PAINT, SILL_PAINT = "#2C3338", "#434547", "#5A5D60"
BOARD_PAINT = "#707276"  # of the board and the casings: a little lighter than the housings before it (owner)
CUSHION = "#7A9CB4"  # of the fifth chair
SCREW, RED, LAMP_GREEN, CREAM = "#9EA3A6", "#A5292B", "#3C9A44", "#CFC6B2"  # small parts of the devices, and the plates of the knob units
FOOT_RING = ("#E1E1E1", "#F6FCFC")  # DN's two paints of a chair's foot ring
PLAIN = {  # DN's own plain paints by the hex his file stores (brief)
    "#686868": CONSOLE,
    "#656565": CONSOLE,
    "#838383": HOUSING,
    "#9D9D9D": PALE,
    "#999999": PALE,
    "#FFFFFF": WHITE,
    "#000000": BLACK,
    "#C0D7F1": STAIR,
    "#DA6666": "#A5292B",
}
PLAIN_OF = {("copier", "#000000"): PALE}  # and where a group wants another: the letters let into the copier, in the paint round them
CHROMA_MOST, LIGHT_LEAST, LIGHT_MOST = 40.0, 25.0, 85.0  # what any other of his paints is held to (brief)
CHAIR = Chair(member=MASTER, middle=CHAIRS[MASTER][:2], faces=CHAIRS[MASTER][3], cushion=BLACK, post=HOUSING, most=CUT_TO["chairs"])
SEAT_TOP = 0.71  # metres: of the large shells of a chair the seat lies under this height, the back over it (D)
SHELL_BEHIND = 0.20  # but for the lower corners of the back, which lie farther behind the middle than any face of the seat, metres (D)
PICTURES = (  # first and last number of his pictures, and what stands for them: material and paint (brief, "Pictures")
    (8, 8, "cab_plain", EDGE),
    (94, 94, "cab_plain", WHITE),
    (95, 95, "carpet", CARPET),
    (96, 96, "cab_plain", STAIR_FLOOR),
    (97, 97, "cab_plain", PALE),  # a maker's plate: blank, in the paint of what it lies on
    (98, 98, "wood", WOOD),
    (122, 125, "cab_plain", DARK),
    (126, 127, "cab_plain", PALE),  # makers' plates too, which only a cut with the wrong winding brings to light
    (128, 128, "cab_plain", DARK),
    (360, 360, "cab_plain", SCREEN),
    (361, 361, "cab_plain", WHITE),
    (362, 362, "cab_plain", STAIR),  # an arrow, part of the stair's wall as the poster, 828
    (367, 372, "cab_plain", WHITE),
    (408, 409, "cab_plain", DARK),
    (410, 410, "cab_plain", SCREEN),
    (412, 412, "cab_plain", "#17181A"),
    (415, 420, "cab_metal", METAL),
    (437, 437, "cab_plain", SCREEN),
    (450, 450, "cab_plain", SCREEN),
    (451, 451, "cab_plain", "#8E9AA6"),  # the thermostat's display
    (827, 827, "cab_plain", PALE),
    (828, 828, "cab_plain", STAIR),
)
# Beside the cut, never in the repo: the SHA-256 of each name of a person or maker that the gate looks for, in small letters, one a line.
NAMES = "cab-names.txt"

# ================================================================ the monitors (brief, "Monitors"; D, moved)
# Middle; wide and high; the bearing it faces and how far it leans back, degrees.
MONITORS = {
    "monitor_020_info": ((0.1075, -2.8841, 0.9215), (0.2922, 0.2262), (202.2, 38.5)),
    "monitor_045_radar": ((-1.2059, -2.9675, 1.0297), (0.3981, 0.3329), (201.6, 15.0)),
    "monitor_102_lights": ((-2.9067, -0.5334, 0.9122), (0.4065, 0.2950), (293.8, 46.3)),
    "monitor_245_desk": ((1.3424, 1.4615, 1.3800), (0.3307, 0.2768), (112.6, 0.0)),
    "monitor_265_radar": ((1.8442, 0.9519, 1.3718), (0.4295, 0.3595), (247.6, 0.0)),
    "monitor_292_radar": ((2.9948, 0.0086, 1.0670), (0.4295, 0.3595), (112.6, 0.0)),
    "monitor_328_flight": ((2.7886, -1.9463, 0.9434), (0.4215, 0.3370), (120.4, 15.0)),
    "monitor_338_radar": ((2.3565, -2.3649, 1.0409), (0.3981, 0.3329), (155.0, 15.0)),
}
FREE_ONE = "monitor_020_info"  # nothing stands before it as seen from the eye
DEEP_RADARS = ("monitor_045_radar", "monitor_338_radar")
OFFICE = (  # the office monitors of each size: how far under the middle of the screen their feet end is the last number (D)
    (("monitor_245_desk",), OfficeShape(OFFICE_OUTER, OFFICE_INNER, neck=0.311)),
    (("monitor_265_radar", "monitor_292_radar"), OfficeShape((0.2350, 0.2000), (0.21475, 0.17975), neck=0.303)),
)
# Boxes that close the back of the author's two flat screens: two corners of each, right, forward and up of its middle, inside his housing (D).
CLOSED_BACKS = {
    "flight data screen": (
        "monitor_328_flight",
        (((-0.2215, -0.0378, -0.1825), (0.2215, -0.004, 0.1825)), ((-0.1945, -0.0758, -0.079), (0.1925, -0.036, 0.1445))),
    ),
    "information screen": ("monitor_020_info", (((-0.190, -0.050, -0.157), (0.190, -0.004, 0.157)),)),
}

# ================================================================ what the devices stand on
DESK = 0.764  # (D)
RADAR_FOOT, RADAR_FOOT_HEAD = (0.090, 0.035), (-0.055, -0.225)  # half sizes of a radar monitor's block, and where it ends inside it (C)
FLIGHT_FOOT, FLIGHT_FOOT_HEAD = (0.090, 0.014), (-0.057, -0.062)  # the same of the flight data screen, which leans back on its lower edge (C)

# ================================================================ the slopes of the consoles (D): outward normal, distance from the axis
SLOPES = {
    "022": ((0.0, 0.57802, 0.81603), -0.9572),
    "292": ((-0.57798, 0.0, 0.81605), -0.9478),
    "067": ((0.45912, 0.44569, 0.76848), -1.4414),
    "112": ((0.69088, -0.01451, 0.72283), -1.3410),
    "corner": ((0.69021, 0.12180, 0.71329), -1.5455),  # between the last two
}
OVER, PLATE_FOOT = 0.004, -0.005  # metres a panel's face lies over its slope, and its back behind its face
# The author let four plates into holes in the wood. A sheet of wood lies so far behind the slope, and reaches so far past the plate (C).
SHEET_BEHIND, SHEET_PAST = 0.001, 0.012

# ================================================================ voice panels (D), about the middle of the screen: right, up
VOICES = (  # that middle, and where it looks to
    ((-0.551, -2.860, 0.939), (202.6, 28.1)),
    ((1.406, -2.860, 0.939), (202.6, 28.1)),
    ((2.878, -1.310, 0.882), (112.6, 54.9)),
    ((-2.576, -2.039, 0.937), (249.2, 23.7)),
)
VOICE_OUTER, VOICE_PLATE, VOICE_HOLE = (-0.1545, -0.1400, 0.1505, 0.1368), (-0.1326, -0.118, 0.1313, 0.1176), (-0.095, -0.073, 0.095, 0.073)
VOICE_DEPTHS, VOICE_LESS = (-0.1050, -0.012, 0.003), 0.002  # back, the rim's back, the front; the housing is so much smaller than the rim
VOICE_SCREWS = ((-0.1412, -0.094), (0.1385, -0.099), (-0.1412, 0.107), (0.1385, 0.110))
VOICE_SLITS, VOICE_SLIT = np.linspace(-0.130, 0.125, 12), (0.012, (-0.080, -0.032))  # in the top: middles; how wide, from where to where forward

# The author's timer sticks on the upper left corner of the last one: which it is, and right and up of the middle there (D).
TIMER_ON, TIMER_SPOT = 3, (-0.1452, 0.1131)
TIMER_SIZE, TIMER_BEFORE = (0.0416, 0.0695, 0.0150), 0.0131  # wide, high and the radius of the corners; how thick
TIMER_DISPLAY, TIMER_KEYS = (-0.0140, 0.0060, 0.0140, 0.0240), ((-0.0095, -0.0060), (0.0095, -0.0060), (0.0, -0.0180))

# ================================================================ knob units (D): a speaker over six knobs, each on a plate of its own
KNOB_UNITS = (  # the slope, and the middle between both plates
    ("022", (1.129, -2.924, 0.901)),
    ("022", (-0.295, -2.924, 0.901)),
    ("292", (2.902, -1.065, 0.898)),
    ("067", (-2.797, -1.896, 0.900)),
)
KNOB_PLATE, KNOB_APART = (0.1175, 0.1392), 0.0775  # wide and high, and how far each lies from the middle between them
KNOB_SIDES = 10
PLATE_KNOBS = (  # right, up, radius, and how far its pointer is turned from upright, clockwise
    (-0.0260, -0.0380, 0.0127, -15.0),
    (0.0277, -0.0380, 0.0127, 20.0),
    (-0.0260, 0.0148, 0.0127, -35.0),
    (0.0277, 0.0148, 0.0127, 5.0),
    (-0.0257, 0.0456, 0.0079, 40.0),
    (0.0277, 0.0457, 0.0076, 105.0),
)
PLATE_KNOB_HIGH, PLATE_SCREWS = 0.0165, tuple((x, y) for x in (-0.0535, 0.0535) for y in (-0.0640, 0.0640))
SPEAKER = tuple((0.0412 * x, 0.012 + 0.0357 * z) for x, z in ((1, 0), (0.5, 1), (-0.5, 1), (-1, 0), (-0.5, -1), (0.5, -1)))  # six corners
SPEAKER_JACKS = ((-0.0295, -0.0455), (0.0295, -0.0455))

# ================================================================ panels with a picture (D), from the middle of each
# By the name of the picture: wide and high; raised keys, left, foot, right, head and height; knobs, right, up, radius, height and paint.
KEYS_RAISED = (0.0090, 0.0043)  # keys that are out, and those that are pressed
FACES = {
    "runway lights": (
        (0.2779, 0.2200),
        (
            *((-0.0923 + 0.0208 * k, 0.0570, -0.0721 + 0.0208 * k, 0.0764, KEYS_RAISED[k in (1, 5, 7)]) for k in range(9)),
            *((-0.0932 + 0.0217 * k, 0.0223, -0.0721 + 0.0217 * k, 0.0417, KEYS_RAISED[k == 1]) for k in range(3)),
            *((-0.0932 + 0.0217 * k, -0.0132, -0.0721 + 0.0217 * k, 0.0062, KEYS_RAISED[k == 2]) for k in range(3)),
            *((0.0524 + 0.0216 * k, foot, 0.0734 + 0.0216 * k, foot + 0.0176, KEYS_RAISED[k == 0]) for foot in (0.0232, -0.0123) for k in range(2)),
        ),
        ((0.0425, 0.0991, 0.0087, 0.0096, BLACK), (-0.0381, 0.1005, 0.0036, 0.0063, LAMP_GREEN)),
    ),
    "radar panel": (
        (0.3346, 0.0859),
        (
            *((left, 0.0146, left + 0.0146, 0.0297, 0.0035) for left in (-0.1608, -0.1394)),
            *((left, foot, left + 0.0147, foot + 0.0151, 0.0035) for foot in (0.0146, -0.0014, -0.0174) for left in (-0.1148, -0.0991)),
            *((left, -0.0172, left + 0.0145, -0.0019, 0.0035) for left in (-0.1580, -0.1423)),
        ),
        (),
    ),
    "recorders": (
        (0.1172, 0.1334),
        ((-0.0071, 0.0185, 0.0072, 0.0312, 0.0047), (-0.0077, -0.0212, 0.0066, -0.0085, 0.0047)),
        (
            *((x, y, 0.0032, 0.0110, SCREW) for x, y in ((-0.0298, -0.0161), (-0.0302, 0.0251), (0.0286, 0.0251), (0.0289, -0.0146))),
            (-0.0367, -0.0503, 0.0032, 0.0110, SCREW),
            *((x, -0.0495, 0.0078, 0.0016, SCREW) for x in (0.0208, 0.0392)),
            (-0.0113, -0.0482, 0.0063, 0.0110, BLACK),
        ),
    ),
    "visual range": (
        (0.2371, 0.1621),
        ((-0.0545, -0.0800, 0.0545, -0.0065, 0.0061), (0.0555, -0.0610, 0.1030, -0.0345, 0.0061)),
        ((-0.0937, -0.0351, 0.0076, 0.0128, BLACK), (-0.0688, -0.0543, 0.0078, 0.0128, BLACK), (-0.0670, -0.0346, 0.0048, 0.0090, SCREW)),
    ),
    "handset unit": (
        (0.0762, 0.0989),
        tuple((x - 0.0042, -0.0212, x + 0.0042, -0.0069, 0.0018) for x in (-0.0191, -0.0103, 0.0098, 0.0190)),
        ((-0.0160, 0.0110, 0.0048, 0.0082, BLACK),),
    ),
}
PANELS = {  # by the name of the picture: the slope, and the middle
    "runway lights": ("112", (-2.963, -1.009, 0.962)),
    "radar panel": ("112", (-2.836, 0.261, 0.864)),
    "recorders": ("112", (-2.983, -0.028, 0.997)),
    "visual range": ("067", (-2.234, -2.560, 0.944)),
    "handset unit": ("292", (2.841, -0.671, 0.853)),
}
HANDSET_UNIT_ROOM = (-0.050, -0.012, -0.0615), (0.050, 0.045, 0.0615)  # what of the author's goes for it, about its middle
RANGE_SCREEN = (0.0, 0.027), (0.199, 0.052)  # the digits of the visual range: right and up of the panel's middle, wide and high (D)
# The twelve double knobs of the radar panel: middles right, middles up; radius and height of the wide one, and of the one on it.
DOUBLE_KNOBS = ((-0.0572, -0.0159, 0.0250, 0.0657, 0.1071, 0.1485), (0.0214, -0.0220)), (0.0079, 0.0157), (0.0054, 0.0268)
DOUBLE_KNOB_SIDES = 10, 7  # of the wide one and of the narrow

# ================================================================ dials: wind displays, wind dials, altimeters and clocks (D)
WIND = (-0.1001, -0.0782, 0.1001, 0.0782), (-0.0785, -0.0538, 0.0785, 0.0602), (-0.0140, 0.0040, 0.0), 0.002  # as framed takes a screen
WINDS, OVER_WIND = (("022", (0.866, -2.902, 0.892)), ("corner", (-2.915, -1.639, 0.944))), 0.012  # metres its screen lies over the slope
WIND_SCREEN = (0.0, 0.0032), (0.157, 0.114)  # right and up of its middle; wide and high
WIND_KNOBS = ((-0.0754, -0.0654, 0.0061, 0.0076), (0.0751, -0.0650, 0.0063, 0.0076), (0.0, -0.0653, 0.0032, 0.0016))  # right, up, radius, height
DIAL_FACES = {  # by the name of the picture: how wide and high, the radius of the corners, raised keys as in FACES, how deep
    "wind direction": (0.1143, 0.018, (), 0.016),
    "wind speed": (0.1143, 0.018, (), 0.016),
    "altimeter": (0.0620, 0.005, tuple((x - 0.0048, -0.0171, x + 0.0048, -0.0063, 0.0035) for x in (-0.0149, -0.0005, 0.0147)), 0.006),
}
DIALS = (  # the picture, the slope, the middle, and how far its face lies over the slope
    ("wind direction", "022", (0.908, -2.789, 0.808), OVER),
    ("wind speed", "022", (0.793, -2.789, 0.808), OVER),
    ("wind direction", "corner", (-2.792, -1.671, 0.825), OVER),
    ("wind speed", "corner", (-2.825, -1.459, 0.830), 0.012),  # it reaches over the fold to the next slope, which rises there
    ("altimeter", "022", (1.010, -2.777, 0.802), OVER),
    ("altimeter", "112", (-2.836, -1.027, 0.845), OVER),
    ("altimeter", "292", (2.977, -0.505, 0.964), OVER),
)
CLOCKS = (("022", (0.867, -3.082, 1.009)), ("292", (3.063, -0.516, 1.006)), ("corner", (-3.009, -1.648, 1.025)))
CLOCK, CLOCK_SCREEN = (0.2048, 0.0413), ((0.0, 0.0), (0.120, 0.024))
CLOCK_KNOBS = (  # right, up, radius, height, paint
    (0.0823, 0.0098, 0.0063, 0.0155, BLACK),
    (-0.0922, 0.0005, 0.0063, 0.0155, BLACK),
    (0.0687, -0.0050, 0.0040, 0.0048, BLACK),
    (-0.0790, 0.0150, 0.0040, 0.0080, BLACK),
    (0.0940, -0.0046, 0.0040, 0.0048, BLACK),
)

# ================================================================ speaker and fire alarm beside the recorders (D)
TANNOY = "112", (-2.9548, 0.1921, 0.9831)  # the speaker's slope and its middle
TANNOY_SIZE, TANNOY_LABEL = 0.1206, (-0.045, 0.036, 0.045, 0.050)  # its side; the blank label, left, foot, right, head
TANNOY_SLOTS, TANNOY_SCREWS = ((0.0, -0.0070), 0.0375, 0.0090, 0.0056), tuple((x, z) for x in (-0.0520, 0.0520) for z in (-0.0520, 0.0540))
# The slots fill a circle: its middle and radius, from one slot to the next, how wide each is.
ALARM = "112", (-2.9757, 0.3967, 1.0219)
ALARM_BODY = (-0.0434, -0.003, -0.0563), (0.0434, 0.018, 0.0563)  # two corners, right, forward from the slope and up
ALARM_PARTS = (  # two corners and paint: the dark bar, the handle's bar and its stem
    ((-0.0313, 0.017, 0.0170), (0.0313, 0.0215, 0.0300), BLACK),
    ((-0.0313, 0.017, 0.0030), (0.0313, 0.0240, 0.0140), HOUSING),
    ((-0.0080, 0.017, -0.0300), (0.0080, 0.0240, 0.0035), HOUSING),
)
ALARM_DISC = (0.0007, 0.0460), 0.0089  # the white dial

# ================================================================ jack panels in the desk's edge (D): middle, and the bearing each looks to
JACKS = (
    ((1.593, -2.359, 0.711), 202.6),
    ((-0.223, -2.359, 0.711), 202.6),
    ((2.433, -0.987, 0.711), 112.6),
    ((-1.831, -2.190, 0.720), 249.1),
)
JACK, JACK_BEFORE, JACK_FOOT = (0.242, 0.073), 0.002, -0.006  # wide and high; how far its face lies before that middle, and its back behind its face

# ================================================================ the clipboard on the partition (D)
CLIPBOARD = (2.862, 0.2980, 0.9237), 22.6
BOARD_SIZE, BOARD_BACK = (0.2980, 0.2110, 0.010), -0.005  # wide, high and the radius of its corners; how far back it reaches
CLIP_BAR = (-0.1300, -0.001, -0.0740), (-0.1130, 0.0080, 0.0750)  # two corners of what presses on the paper
CLIP_LEVER = (  # its two ends, how far right and forward, and half how high
    (-0.1220, 0.0078, 0.0560),
    (-0.1450, 0.0160, 0.0250),
    (-0.1574, 0.0225, 0.0110),
)
CLIP_THICK = 0.0015

# ================================================================ keyboards (D, moved): middle of the key plate's foot, and the bearing it looks to
RADAR_KEYBOARD_PLACES = (((2.120, -2.260, DESK), 155.6), ((-1.048, -2.567, DESK), 202.1))
KEY_SHEET = (512, 480)  # pixels of the picture of the radar keys, which the block of keys fills
FLIGHT_KEYBOARD = (2.564, -1.995, DESK), 123.6
COMPUTER_KEYS = (((1.947, 1.079, 1.084), (247.6, 86.8)), ((0.139, -2.604, 0.780), (202.6, 86.8)))  # the middle of each dark top

# ================================================================ orange radios (C): the foot of the back edge; where it looks to and leans back
RADIOS = (((-1.650, -3.085, DESK), (201.2, 23.3)), ((0.147, 3.100, DESK), (22.6, 23.3)))
RADIO_FEET = DESK - 0.0025  # what the shared radio is told the desk's height is: its handle ends 1 to 2 mm over it

# ================================================================ strip printers (D): the middle of the window, and the bearing
PRINTERS = ((2.601, -1.615, 0.926), 123.1), ((1.948, -2.621, 0.930), 202.6)
PRINTER_FRONT = (-0.0661, -0.0745, 0.1197, 0.0370), 0.0014  # left, foot, right and head of the new dark front, and how far forward it lies
PRINTER_SLOT = (-0.0260, -0.0391, 0.0993, -0.0279), 0.0022
PRINTER_UNIT, PRINTER_LEANS = ((-0.0479, -0.0140, -0.0222), (0.0671, 0.0, 0.0338)), 18.4  # the unit with the window, two corners, leaning back
PRINTER_WINDOW, PRINTER_KNOB = (0.068, 0.015), (0.0557, 0.0119, 0.0031, 0.0030, "#2F4F86")
PRINTER_ROOM = (-0.0490, -0.0125, -0.0615), (0.1000, 0.0230, 0.0365)  # what of the author's goes for it

# ================================================================ papers on the desk (D): picture; X and Y; wide and high; the bearing read from
PAPERS = (
    ("paper plan", (1.09, -2.54), (0.36, 0.24), 202.6),
    ("paper plan", (0.68, -2.54), (0.31, 0.24), 202.6),
    ("paper plan", (1.53, -2.53), (0.27, 0.20), 202.6),
    ("paper table", (-0.32, -2.53), (0.31, 0.22), 202.6),
    ("paper table", (-0.71, -2.60), (0.19, 0.10), 202.6),
    ("paper table", (-0.71, -2.47), (0.19, 0.10), 202.6),
    ("paper table", (2.57, -1.18), (0.22, 0.13), 112.6),
)
PAPER_OVER = 0.002

# ================================================================ the copier (D): a dark sheet behind the two slots at the foot of its hollow front
COPIER_SHEET, COPIER_SHEET_Y = (-0.800, DESK, -0.620, 0.836), 2.500  # X and Z of two corners, and where it lies
# The cut leaves slits as wide as a hair in the sink's bowl and drain. A sheet in its paint lies so far under it: X and Y of two corners (C).
SINK_SHEET, SINK_SHEET_UNDER = (0.640, 2.860, 0.970, 3.190), 0.002

# ================================================================ keys under the information screen (D), right and up of its middle
INFO_KEYS = (
    *((-0.0653, -0.1382), (-0.0312, -0.1289), (-0.0303, -0.1485), (-0.0018, -0.1387)),
    *((0.0276, -0.1290), (0.0281, -0.1491), (0.0611, -0.1293), (0.0617, -0.1497)),
)
INFO_KEY, INFO_BAR = 0.0120, (-0.0790, -0.1585, 0.0730, -0.1205)  # a key's side; the plain field they lie on, which closes the holes of his
INFO_FRONT, INFO_PAINT = (0.0036, 0.0060), "#606060"  # how far forward the field lies, and the faces of the keys; the paint of his front

# ================================================================ lamps (D, lowered with the ceiling)
# The middle of the lens and the way it looks, and how far behind the lens the neck ends in the ceiling.
LAMPS = (
    ((-1.987, -1.190, 3.165, -0.014, 0.020, -1.000), 0.190),
    ((-1.048, -1.814, 3.153, -0.008, 0.012, -1.000), 0.202),
    ((-0.157, -1.876, 3.153, -0.019, -0.264, -0.964), 0.209),
    ((0.764, -1.875, 3.152, 0.072, -0.142, -0.987), 0.206),
    ((1.703, -0.937, 3.117, 0.065, -0.128, -0.990), 0.240),
)

# ================================================================ pictures: where each lies (brief)
# Left, top, wide, high in pixels of its sheet.
PLACES = {
    "radar panel": (6, 6, 768, 230),
    "paper plan": (786, 6, 226, 150),
    "paper table": (786, 168, 96, 68),
    "radar keys": (6, 248, *KEY_SHEET),
    "runway lights": (530, 248, 480, 383),
    "computer keys": (530, 643, 488, 148),
    "visual range": (6, 740, 300, 208),
    "recorders": (318, 803, 176, 200),
    "wind direction": (506, 803, 144, 144),
    "wind speed": (662, 803, 144, 144),
    "altimeter": (818, 803, 96, 96),
    "handset unit": (926, 803, 90, 114),
    "jack panel": (506, 959, 254, 58),
    "voice": (6, 6, 330, 253),
    "wind": (6, 271, 220, 160),
    "clock": (348, 6, 158, 37),
    "range": (348, 55, 158, 40),
    "printer": (348, 107, 158, 63),
}
SHEETS = Sheets(PLACES, on_screens=("voice", "wind", "clock", "range", "printer"), pictures=1024, screens=512)
# ================================================================ what is on them (brief, "Pictures")
READ = (92, 133, 138, 201, 349, 375, 409, 412, 445, 455, 487, 826)  # the only pictures of DN's that cab_cut.py may open
PHOTO_OF = {
    "radar panel": 92,
    "runway lights": 445,
    "computer keys": 412,
    "visual range": 455,
    "recorders": 133,
    "wind direction": 349,
    "wind speed": 487,
    "altimeter": 138,
    "handset unit": 409,
    "jack panel": 201,
}
WIND_PHOTO, RADAR_PHOTO = 375, 826
SCREEN_PICTURES = {"radar": 1024, "info": 1024, "lights": 512, "desk": 512, "flight": 512}  # pixels a side
RADAR_TARGETS = ((590, 520), (690, 540), (830, 575), (380, 300), (650, 730))  # pixels (C)
TOWER_NAME = "MONTEREY ATCT"  # on the information screen
RUNWAYS = (((320.1, 541), (105.1, 1865)), ((80.2, 738), (99.4, 1735)))  # bearing and metres of both ends from the tower: 10R/28L, 10L/28R (W)
RUNWAY_ROOM = (0.10, 0.20, 0.75, 0.85)
RANGE_LINES = ("10R 6500", "28L 6500")

# The flight data screen, in parts of its side: rows of bars from where to where, how high one is, how many bars; the line and the bar under it (C).
FLIGHT_ROWS, FLIGHT_BAR, FLIGHT_BARS = np.linspace(0.06, 0.55, 9), 0.012, (5, 3, 4, 5, 4, 3, 5, 4, 3)
FLIGHT_LINE, FLIGHT_LAST, FLIGHT_INK = 0.86, (0.06, 0.90, 0.16), "#3C7A34"

# Papers (C): their white is WHITE. The plan: what it draws its runways in, how thick, and where, in parts of the sheet; its frame; its three bars.
PLAN_INK, PLAN_THICK, PLAN_ROOM, PLAN_FRAME = "#3A3C3E", (5.0, 3.0), (0.09, 0.14, 0.91, 0.72), 0.03
PLAN_BARS = tuple((0.62, top, right, top + 0.035) for top, right in ((0.76, 0.93), (0.825, 0.86), (0.89, 0.90)))
TABLE_INK, TABLE_ROWS, TABLE_COLUMNS, TABLE_ROOM = "#8F9498", 5, 6, (0.09, 0.14, 0.93, 0.92)

# The keys of the radar keyboard, row by row from the far one (D), and the paint of each kind with that of the bar for its word.
KEY_COLOURS = ("GGGGWWGGGG", "GGGGWWGGGG", "YYYR", "GGGGGGGGWW", "GGGGGWGGWW", "WWWWWWWBBB", "WWWWWWWBBB", "WWWWWGWBBB", "GWWWGGWWBW")
KEY_PAINTS = {
    "G": ("#3A7348", "#B9C2B6"),
    "W": ("#D8D5C8", "#6A6C6A"),
    "B": ("#5B8FBF", "#2B3A48"),
    "Y": ("#CDB93A", "#5A5220"),
    "R": ("#A5292B", "#D0BDB6"),
}
KEY_BAR_HIGH = 5  # pixels

# ================================================================ what tiles: metres a picture covers, across and along (brief)
TILES, WOOD_TILE = {"carpet": (1.0, 1.0), "ceiling": (0.61, 0.61)}, (0.45, 0.90)
TILE_PAINTS = TilePaints(carpet=("#1C2225", CARPET, "#3E464C"), laminate=WOOD, wood=WOOD, ceiling=CEILING_PAINT, ceiling_line="#616466")
WOOD_SIZE, WOOD_SEED = (512, 1024), 747  # pixels
# The grain is two sets of streaks, fine and broad: the shortest and the longest wave across, the shortest along, pixels, and the share of each.
# No wave is longer than 7 cm across, so that nothing in it can be told again from one tile to the next (C).
WOOD_GRAIN = (((2.5, 9.0), 240.0, 0.80), ((9.0, 80.0), 600.0, 0.55))
WOOD_WAVE, WOOD_BEND = ((200.0, 512.0), 700.0), 3.0  # the waves in which the streaks bend, and how many pixels
WOOD_DEPTH = 0.12  # how much lighter and darker than its paint it gets, in sRGB: 5 L* up and down
PICTURED = (*TILES, "wood", "pictures")  # their colour is their picture's, so their vertex colour holds the shading alone
PAINTWORK = Paintwork(MATERIALS, (SCREEN, 0.80), tuple(MONITORS), PICTURED)
DEVICE_PAINTS = DevicePaints(
    console=CONSOLE, housing=HOUSING, white=WHITE, dark=DARK, black=BLACK, metal=METAL, screen=SCREEN, orange=ORANGE
)


def paint_of(picture, colour, alpha, group):
    """The material and the paint (hex) that stand for one of DN's. alpha is not asked: of see-through things only the sink's are left."""
    if group == "sink":
        return "cab_metal", SINK
    if picture >= 0:
        return next((m, h) for low, high, m, h in PICTURES if low <= picture <= high)
    stored = to_hex(textures.to_srgb(colour))
    if group == "chairs" and stored in FOOT_RING:
        return "cab_metal", METAL
    return "cab_plain", PLAIN_OF.get((group, stored)) or PLAIN.get(stored) or held(colour, CHROMA_MOST, (LIGHT_LEAST, LIGHT_MOST))


# ================================================================ DN's parts and what closes his room
def build_room(cut):
    """What is no thing of its own: carpets, desks, consoles, fronts, raised corner, partition, stair and counter, and the faces that close it."""
    corners, looks = cut.part("room")
    up = normalised(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]))[:, 2]
    doubled = in_any(corners, (POCKETS,)) & (np.abs(up) < UPRIGHT) & (looks == plain(BLACK))
    corners, looks, up = corners[~doubled], looks[~doubled], up[~doubled]
    # The desk's plane runs on in white under the consoles, and in the app it shows as dashes at their foot.
    showing = in_any(corners, WHITE_HAIRS) | on_desk(corners, up)
    looks = np.where(showing & (looks == plain(WHITE)), f"wood {WOOD}", looks)
    corners, looks, planes = level_planes(corners, looks)
    level = np.char.startswith(looks, "carpet") & (np.ptp(corners[..., 2], axis=1) < 0.002)
    wood = f"wood {WOOD}"
    split, split_looks = halved(corners[~level], np.where(looks[~level] == wood, plain(WOOD), looks[~level]), LONG_LOW, LONG_WALLS)
    made = [finish(split, np.where(split_looks == plain(WOOD), wood, split_looks)), *close_holes()]
    heights = corners[level][:, 0, 2].round(2)
    made += [build_carpet(corners[level][heights == z], CARPET) for z in np.unique(heights)]
    return join([*made, *planes, *sheets_behind()])


def looking(point, normal):
    """The place of a thing at a point that looks along a normal."""
    return facing(FRAME, point, AXIS - math.degrees(math.atan2(normal[1], normal[0])), math.degrees(math.asin(np.clip(normal[2], -1, 1))))


def gridded(corners, place, step, look):
    """Flat triangles as one sheet cut along a square grid of so many metres. place lies in their plane and looks out of it."""
    own = place.own(corners)[..., [0, 2, 1]] * CARPET_GRID / step  # right, up, out: build_carpet cuts a level sheet, along a grid of its own
    own[..., 2] = 0.0
    sheet = build_carpet(own, WHITE)
    level = np.dstack([sheet.corners[..., 0], np.zeros(sheet.corners.shape[:2]), sheet.corners[..., 1]]) * step / CARPET_GRID
    material, paint = look.split()
    n = len(sheet)
    return Soup(place.world(level), np.tile(place.ways[1], (n, 3, 1)), [material] * n, [paint] * n)


def level_planes(corners, looks):
    """Takes the large planes of the wood and of the stair's walls out of a group and gives them back as sheets cut along a grid.

    The author's faces there are fans of long triangles, on which the shading of their few corners draws wedges.
    """
    way = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])
    large = np.linalg.norm(way, axis=1) / 2
    way /= np.maximum(2 * large, 1e-12)[:, None]
    waiting, gone, made = np.isin(looks, (f"wood {WOOD}", plain(STAIR))), np.zeros(len(corners), bool), []
    for t in np.argsort(-large):
        if not waiting[t]:
            continue
        near = np.abs((corners - corners[t, 0]) @ way[t]).max(1) < PLANE_OFF
        mine = waiting & near & (way @ way[t] > PLANE_SQUARE) & (looks == looks[t])
        waiting &= ~mine
        if large[mine].sum() > PLANE_LEAST:
            made += plane_sheets(corners[mine], way[t], looks[t])
            gone |= mine
    return corners[~gone], looks[~gone], made


def plane_sheets(corners, normal, look):
    """One plane as sheets cut along a grid. The desk round the room falls into one for each side of the tower, mitred where two of them meet."""
    parts = [(corners, looking(corners[0, 0], normal))]
    if on_desk(corners, normal[2])[0]:
        cap = in_any(corners, CAPS)
        parts = [(corners[cap], facing(FRAME, corners[0, 0], SIDES[0], 90.0))]
        parts += [(in_sector(corners[~cap], k), facing(FRAME, corners[0, 0], side, 90.0)) for k, side in enumerate(SIDES)]
    step = SLOPE_GRID if SLOPING < abs(normal[2]) < LEVEL else PLANE_GRID
    return [gridded(part, on_grid(part, place, step), step, look) for part, place in parts if len(part)]


def on_grid(corners, place, step):
    """A place moved in its plane to the middle of some triangles, and from there to the grid that starts at the axis.

    So two planes that meet along an edge are cut at the same points of it.
    """
    own = place.own(corners).reshape(-1, 3)
    middle = place.world((own.min(0) + own.max(0)) / 2)
    off = place.ways @ middle
    off = np.round(off / step) * step - off
    return Place(middle + off[0] * place.ways[0] + off[2] * place.ways[2], place.ways)


def in_any(corners, boxes):
    """Which triangles lie wholly in one of some upright boxes, each given by two corners."""
    return np.any([boxed(corners, *box) for box in boxes], axis=0)


def on_desk(corners, up):
    """Which triangles lie on the desk that runs round the room. up is how far each looks up."""
    return (np.abs(corners[..., 2] - DESK).max(1) < 0.002) & (up > LEVEL)


def in_sector(corners, k):
    """What of some triangles lies nearer to one side of the tower than to any other, as triangles."""
    made, own = [], ray(FRAME, SIDES[k], 0)
    for points in corners:
        points = list(points)
        for side, more in zip(SIDES, FARTHER, strict=True):
            if side != SIDES[k] and points:
                points = clipped(points, ray(FRAME, side, 0) - own, more - FARTHER[k])
        made += [(points[0], points[i], points[i + 1]) for i in range(1, len(points) - 1)]
    return np.array(made).reshape(-1, 3, 3)


def grained(soup):
    """The same triangles with the places of the wood in its picture: the grain runs up fronts, and along the edge of slopes and desks."""
    mine = soup.material == "wood"
    if not mine.any():
        return soup
    corners, uv = soup.corners[mine], soup.uv.copy()
    face = normalised(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]))
    up, way = face[:, 2], np.tile([0.0, 0.0, 1.0], (len(face), 1))
    way = np.where(np.abs(up)[:, None] > SLOPING, np.cross(way, face), way)
    way[np.abs(up) > LEVEL] = 1.0, 0.0, 0.0
    sides = np.array([facing(FRAME, (0, 0, 0), side).ways[0] for side in SIDES])
    desk = on_desk(corners, up)
    way[desk] = sides[half_widths(FRAME, corners[desk].mean(1)).argmax(1)]
    way[desk & in_any(corners, CAPS)] = 1.0, 0.0, 0.0
    along_ = normalised(way - (way * face).sum(1, keepdims=True) * face)
    across_ = np.cross(along_, face)
    uv[mine] = np.stack([np.einsum("nij,nj->ni", corners, w) for w in (across_, along_)], 2) / WOOD_TILE
    return Soup(soup.corners, soup.normals, soup.material, soup.paint, uv)


def close_holes():
    """Faces for the places where DN's room is open: the partition's cut end, the counter's side at the stair, and the floor under the stair."""
    yield flat([(BOARD[0], y, z) for y, z in PARTITION_END], "wood", WOOD, (1, 0, 0))
    foot = BOARD_ROWS[0]
    for (ax, ay), (bx, by) in pairwise(COUNTER_EDGE):
        toward_stair = (-(by - ay), bx - ax, 0)
        yield flat([(ax, ay, foot), (bx, by, foot), (bx, by, COUNTER_TOP), (ax, ay, COUNTER_TOP)], "cab_plain", STAIR, toward_stair)
    yield flat(outline(FRAME, (*BOARD, foot)), "cab_plain", STAIR_FLOOR, (0, 0, 1))


def sheets_behind():
    """Wood just behind the slopes, where the author let a plate into a hole there."""
    let_in = [(on_slope(*row, OVER), CLOCK) for row in CLOCKS] + [(on_slope(*PANELS["recorders"], OVER), FACES["recorders"][0])]
    for place, (wide, high) in let_in:
        x, z = wide / 2 + SHEET_PAST, high / 2 + SHEET_PAST
        made = Parts()
        sheet_of(made, (-x, -z, x, z), -OVER - SHEET_BEHIND, f"wood {WOOD}")
        yield made.soup().placed(place)


def shell_corners(corners, looks):
    """Which faces of the master are the lower corners of its back's shell: they lie so low that build_chairs would take them for the seat."""
    behind = (corners - [*CHAIR.middle, 0]) @ -ray(FRAME, CHAIR.faces, 0)
    low = (corners[..., 2].max(1) < SEAT_TOP) & (behind.min(1) > SHELL_BEHIND)
    return low & np.char.startswith(looks, plain(HOUSING))


class WithoutCorners:
    """The cut as build_chairs reads it, without the shell's lower corners: rounded with the seat they would come apart from the shell."""

    def __init__(self, cut):
        self.cut = cut

    def part(self, name, member, whole):
        corners, looks = self.cut.part(name, member, whole=whole)
        kept = ~shell_corners(corners, looks) if whole else np.ones(len(corners), bool)
        return corners[kept], looks[kept]


class BlueChair:
    """The same, with the seat and the back's cushion of the master in blue."""

    def __init__(self, cut):
        self.cut = cut

    def part(self, name, member, whole):
        corners, looks = self.cut.part(name, member, whole=whole)
        soft = (corners[..., 2].max(1) < SEAT_TOP) | (looks == plain(BLACK)) | (looks == plain(BLACK) + " back")
        return corners, np.where(whole & soft, plain(CUSHION), looks)


def build_all_chairs(cut):
    """The five chairs, all copies of one, the collars at the feet of their posts, and the lower corners of their backs."""
    places = [(x, y, CHAIR.faces - faces, floor) for x, y, floor, faces in CHAIRS]
    corners, looks = cut.part("chairs", MASTER, whole=True)
    low, rest = shell_corners(corners, looks), WithoutCorners(cut)
    low = finish(corners[low], looks[low])
    backs = [low.turned(turned, CHAIR.middle, (x, y, floor)) for x, y, turned, floor in places]
    grey = replace(CHAIR, most=CHAIR.most - len(low))  # or the rest of the chair would be cut to so many more
    blue = replace(grey, cushion=CUSHION)
    made = [build_chairs(FRAME, rest, grey, [p for i, p in enumerate(places) if i != BLUE])]
    made += [build_chairs(FRAME, BlueChair(rest), blue, [places[BLUE]]), chair_collars(places, HOUSING)]
    return join([*made, *backs])


def build_light_gun(cut):
    """The author's light gun with the cord it hangs on."""
    x, y, foot = CORD
    r, turns = CORD_THICK / 2, 2 * np.pi * np.arange(CORD_SIDES) / CORD_SIDES
    cord = Parts()
    cord.loft([[(x + r * math.cos(t), y + r * math.sin(t), z) for t in turns] for z in (foot, CEILING[2])], plain(BLACK), (False, False))
    return join([finish(*cut.part("light gun")), cord.soup()])


# ================================================================ pictures
def draw_images(photos):
    """Every image of the cab by its name. photos holds the pictures that cab_cut.py kept, by their number."""
    size, small = SCREEN_PICTURES, draw_screens(photos[str(WIND_PHOTO)], SHEETS.screens, PLACES, "")
    draw_visual_range(small, PLACES["range"], *RANGE_LINES)
    screens = {
        "radar": draw_radar(squared(photos[str(RADAR_PHOTO)], size["radar"]), size["radar"], RADAR_TARGETS),
        "info": draw_info(size["info"], TOWER_NAME),
        "lights": draw_lights(size["lights"], RUNWAYS, RUNWAY_ROOM),
        "desk": draw_desk(size["desk"]),
        "flight": draw_flight(size["flight"]),
        "screens": small,
    }
    tiles = draw_tiles(TILE_PAINTS, TILES)
    drawn = {name: made.pixels for name, made in screens.items()} | {name: tiles[name] for name in TILES} | {"wood": draw_wood(*WOOD_SIZE)}
    found = {name: photos[str(number)] / 255 for name, number in PHOTO_OF.items()}
    papers = {"radar keys": draw_radar_keys, "paper plan": draw_plan, "paper table": draw_table}
    found |= {name: draw(*PLACES[name][2:]).pixels for name, draw in papers.items()}
    return draw_all(drawn, {"pictures": draw_pictures(found, SHEETS).pixels})


def squared(lines, size):
    """The lines of the radar map brought to a square of so many pixels, each pixel between its neighbours.

    The part of the map that is used is as wide to its height as the screens, so its circles are ovals here and round there.
    """
    high, wide = lines.shape
    at = lambda count: np.clip((np.arange(size) + 0.5) * count / size - 0.5, 0, count - 1)
    x, y, made = at(wide), at(high), lines.astype(float)
    left, top = np.minimum(x.astype(int), wide - 2), np.minimum(y.astype(int), high - 2)
    made = made[:, left] + (made[:, left + 1] - made[:, left]) * (x - left)
    return made[top] + (made[top + 1] - made[top]) * (y - top)[:, None]


def draw_flight(size):
    """The flight data screen: rows of green bars, a line and one more bar, none of which can be read."""
    made = Sheet(size, size, "#050606")
    for row, (top, count) in enumerate(zip(FLIGHT_ROWS, FLIGHT_BARS, strict=True)):
        left = 0.06
        for k in range(count):
            wide = 0.05 + 0.03 * ((3 * row + 2 * k) % 4)
            made.box([c * size for c in (left, top, left + wide, top + FLIGHT_BAR)], FLIGHT_INK)
            left += wide + 0.03 + 0.02 * ((row + k) % 3)
    made.line([(0.04 * size, FLIGHT_LINE * size), (0.96 * size, FLIGHT_LINE * size)], 1.5, FLIGHT_INK)
    left, top, right = FLIGHT_LAST
    made.box([c * size for c in (left, top, right, top + FLIGHT_BAR)], FLIGHT_INK)
    return made


def draw_plan(wide, high):
    """A sheet with the two runways, north up, a frame and three grey bars. Nothing on it can be read."""
    made, inset = Sheet(wide, high, WHITE), PLAN_FRAME * wide
    made.ring((inset, inset, wide - inset, high - inset), 1.2, TABLE_INK)
    ends = np.array([[(d * math.sin(math.radians(b)), -d * math.cos(math.radians(b))) for b, d in runway] for runway in RUNWAYS])
    low, high_ = ends.min((0, 1)), ends.max((0, 1))
    room = np.array(PLAN_ROOM).reshape(2, 2) * (wide, high)
    scale = ((room[1] - room[0]) / (high_ - low)).min()
    for runway, thick in zip(room.mean(0) + (ends - (low + high_) / 2) * scale, PLAN_THICK, strict=True):
        made.line(runway, thick, PLAN_INK)
    for left, top, right, foot in PLAN_BARS:
        made.box((left * wide, top * high, right * wide, foot * high), TABLE_INK)
    return made


def draw_table(wide, high):
    """A sheet with a frame round rows and columns of grey bars that stand for figures."""
    made, (left, top, right, foot) = Sheet(wide, high, WHITE), TABLE_ROOM
    made.ring((2.5, 2.5, wide - 2.5, high - 2.5), 1.0, TABLE_INK)
    across, down = (right - left) * wide / TABLE_COLUMNS, (foot - top) * high / TABLE_ROWS
    for row in range(TABLE_ROWS):
        for column in range(TABLE_COLUMNS):
            x, y = left * wide + column * across, top * high + row * down
            made.box((x, y, x + across * (0.55 + 0.1 * ((row + column) % 3)), y + 0.45 * down), TABLE_INK)
    return made


def draw_radar_keys(wide, high):
    """The keys of the radar keyboard from above, each in the paint of its kind with a bar for its word."""
    made, one = Sheet(wide, high, DARK), wide / 10
    for r, ((top, foot), kinds) in enumerate(zip(key_rows(), KEY_COLOURS, strict=True)):
        left = 0.0
        for k, (kind, units) in enumerate(zip(kinds, WIDE_KEYS if r == WIDE_ROW else (1.0,) * 10, strict=True)):
            ground, bar = KEY_PAINTS[kind]
            right, middle = left + units * one, (top + foot) / 2
            made.box((left + 1, top + 1, right - 1, foot - 1), ground)
            half = one * (0.20 + 0.05 * ((r + 2 * k) % 3))
            made.box(((left + right) / 2 - half, middle - KEY_BAR_HIGH / 2, (left + right) / 2 + half, middle + KEY_BAR_HIGH / 2), bar)
            left = right
    return made


def draw_wood(wide, high):
    """Upright grain without a knot that wraps both ways: fine and broad streaks that bend a little."""
    grain = sum(share * waves((high, wide), WOOD_SEED + k, across_, along_) for k, (across_, along_, share) in enumerate(WOOD_GRAIN))
    bend = WOOD_BEND * waves((high, wide), WOOD_SEED + len(WOOD_GRAIN), *WOOD_WAVE)
    at = np.arange(wide) + bend
    left, row = np.floor(at).astype(int), np.arange(high)[:, None]
    grain = grain[row, left % wide] * (1 - at + left) + grain[row, (left + 1) % wide] * (at - left)
    return np.clip(textures.rgb(WOOD) * (1 + WOOD_DEPTH * np.clip(grain / 2, -1, 1))[..., None], 0, 1)


# ================================================================ places
def on_slope(slope, middle, over):
    """The place of a thing that lies square to a slope of the consoles, over metres before it. middle is moved there square to the slope."""
    normal, off = np.array(SLOPES[slope][0]), SLOPES[slope][1]
    normal, off = normal / np.linalg.norm(normal), off / np.linalg.norm(normal)
    middle = np.array(middle) - (np.array(middle) @ normal - off - over) * normal
    bearing = AXIS - math.degrees(math.atan2(normal[1], normal[0]))
    return facing(FRAME, middle, bearing, math.degrees(math.asin(normal[2])))


def voice_places():
    return [facing(FRAME, middle, *looks) for middle, looks in VOICES]


def knob_places():
    """For each knob unit the place of the plate with the knobs, and that of the speaker over it."""
    for slope, middle in KNOB_UNITS:
        place, off = on_slope(slope, middle, OVER), np.array([0, 0, KNOB_APART])
        yield Place(place.world(-off), place.ways), Place(place.world(off), place.ways)


def jack_places():
    for middle, bearing in JACKS:
        yield facing(FRAME, np.array(middle) + JACK_BEFORE * ray(FRAME, bearing, 0), bearing)


def beside(cut, name, rooms):
    """What stays of a group of the cut when that goes which lies wholly in one of some rooms. A room is a place and two corners in its axes."""
    corners, looks = cut.part(name)
    gone = np.any([inside(corners, place, room) for place, room in rooms], axis=0)
    print("STAYS", name, int((~gone).sum()), "of", len(gone))
    return corners[~gone], looks[~gone]


# ================================================================ shapes on the face of a device
def knob(made, spot, radius, high, paint):
    """A round knob that stands before the face of a panel. spot is right and up of its middle."""
    x, z = spot
    made.lathe((x, 0.0, z), ((-0.001, radius), (0.7 * high, 0.92 * radius), (high, 0.74 * radius)), KNOB_SIDES, plain(paint))


def disc(made, spot, radius, before, paint):
    """A flat round spot on a face."""
    x, z = spot
    turns = np.radians(np.arange(8) * 45 + 22.5)
    made.face([(x + radius * math.cos(t), before, z + radius * math.sin(t)) for t in turns], plain(paint), (0, 1, 0))


def sheet_of(made, box, before, look):
    """A flat rectangle that looks forward; box holds its left, foot, right and head."""
    x0, z0, x1, z1 = box
    made.face([(x0, before, z0), (x1, before, z0), (x1, before, z1), (x0, before, z1)], look, (0, 1, 0))


def border(made, outer, inner, before, look):
    """A flat frame between two rectangles that looks forward."""
    corners = lambda box: ((box[0], before, box[1]), (box[2], before, box[1]), (box[2], before, box[3]), (box[0], before, box[3]))
    one, two = corners(outer), corners(inner)
    for i in range(4):
        j = (i + 1) % 4
        made.face([one[i], one[j], two[j], two[i]], look, (0, 1, 0))


def raised(made, keys, uv):
    """Low boxes on the face of a panel that carry its picture: left, foot, right, head and height of each."""
    for x0, z0, x1, z1, high in keys:
        made.loft([[(x, y, z) for x, z in ((x0, z0), (x1, z0), (x1, z1), (x0, z1))] for y in (-0.001, high)], IN_PICTURES, (False, True), uv)


def corners_cut(wide, high, radius):
    """The outline of a plate with round corners, right and up of its middle."""
    x, z, turns = wide / 2 - radius, high / 2 - radius, np.radians((0, 45, 90))
    quarters = ((x, z, 0), (-x, z, 90), (-x, -z, 180), (x, -z, 270))
    return [(a + radius * math.cos(t + math.radians(q)), b + radius * math.sin(t + math.radians(q))) for a, b, q in quarters for t in turns]


def screen_in(place, kind, spot, size):
    """A small screen before the face of a thing: its picture, right and up of the thing's middle, wide and high."""
    out = place.ways[1]
    looks = AXIS - math.degrees(math.atan2(out[1], out[0])), math.degrees(math.asin(out[2]))
    return small_screen(FRAME, (kind, place.world((spot[0], 0.0, spot[1])), size, looks), (), SHEETS, WHITE)


# ================================================================ devices on the slopes
def voice_panel():
    """One voice panel, closed behind: its housing with slits in the top, a black rim, a pale plate and the dark ground of its screen."""
    made, (back, rim, front) = Parts(BLACK), VOICE_DEPTHS
    x0, z0, x1, z1 = VOICE_OUTER
    less = VOICE_LESS
    made.box((x0 + less, back, z0 + less), (x1 - less, rim, z1 - less), plain(HOUSING))
    ring = lambda y: [(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)]
    made.face(ring(rim), plain(BLACK), (0, -1, 0))
    framed(made, (VOICE_OUTER, VOICE_HOLE, (rim, front, 0.0), 0.001), SCREEN)
    border(made, VOICE_PLATE, VOICE_HOLE, front + 0.0006, plain("#A9ABAC"))
    for spot in VOICE_SCREWS:
        disc(made, spot, 0.0048, front + 0.0006, SCREW)
    wide, (y0, y1) = VOICE_SLIT
    for x in VOICE_SLITS:
        z = z1 - less + 0.0006
        made.face([(x - wide / 2, y0, z), (x + wide / 2, y0, z), (x + wide / 2, y1, z), (x - wide / 2, y1, z)], plain(RADAR_PANEL_PAINT), (0, 0, 1))
    return made.soup()


def build_voice_panels():
    one, places = voice_panel(), voice_places()
    return join([*(one.placed(place) for place in places), *(screen_in(place, "voice", (0.0, 0.0), (0.190, 0.146)) for place in places)])


def plate_of(made, paint):
    """The plate that a part of a knob unit lies on, with its four screws."""
    wide, high = KNOB_PLATE
    made.box((-wide / 2, PLATE_FOOT, -high / 2), (wide / 2, 0.0, high / 2), plain(paint))
    for spot in PLATE_SCREWS:
        disc(made, spot, 0.0028, 0.0006, SCREW)


def build_knob_units():
    """All knob units: a plate with six knobs and their pointers, and over it one with a dark speaker and two small jacks."""
    knobs, speaker = Parts(), Parts()
    for made in (knobs, speaker):
        plate_of(made, CREAM)
    for x, z, radius, turned in PLATE_KNOBS:
        knob(knobs, (x, z), radius, PLATE_KNOB_HIGH, BLACK)
        way = np.array([math.sin(math.radians(turned)), math.cos(math.radians(turned))])
        side = 0.0011 * np.array([way[1], -way[0]])
        ends = (0.1 * radius * way - side, 0.1 * radius * way + side, 0.7 * radius * way + side, 0.7 * radius * way - side)
        knobs.face([(x + a, PLATE_KNOB_HIGH + 0.0005, z + b) for a, b in ends], plain(WHITE), (0, 1, 0))
    speaker.face([(x, 0.0006, z) for x, z in SPEAKER], plain(DARK), (0, 1, 0))
    for x, z in SPEAKER_JACKS:
        sheet_of(speaker, (x - 0.0026, z - 0.0026, x + 0.0026, z + 0.0026), 0.0006, plain(DARK))
    plates = knobs.soup(), speaker.soup()
    return join([one.placed(place) for pair in knob_places() for one, place in zip(plates, pair, strict=True)])


def flat_panel(picture):
    """A thin plate with a picture, raised keys and knobs, on its slope."""
    size, keys, knobs = FACES[picture]
    made, _, _ = panel(Front(picture, size, (size,), (), None), PLATE_FOOT, SHEETS, BLACK)
    raised(made, keys, picture_over(SHEETS, picture, size))
    for x, z, *more in knobs:
        knob(made, (x, z), *more)
    if picture == "radar panel":
        double_knobs(made)
    return made.soup().placed(on_slope(*PANELS[picture], OVER))


def double_knobs(made):
    """The knobs of the radar panel, each with a smaller one on it."""
    (across, rows), (wide, high), (narrow, more) = DOUBLE_KNOBS
    sides, fewer = DOUBLE_KNOB_SIDES
    for x, z in ((x, z) for z in rows for x in across):
        made.lathe((x, 0.0, z), ((-0.001, wide), (high, 0.94 * wide)), sides, plain(BLACK))
        made.lathe((x, 0.0, z), ((high - 0.001, narrow), (more, 0.85 * narrow)), fewer, plain(DARK))


def build_visual_range():
    place = on_slope(*PANELS["visual range"], OVER)
    return join([flat_panel("visual range"), screen_in(place, "range", *RANGE_SCREEN)])


def build_recorders():
    """The recorders, the speaker with its slots and the fire alarm."""
    speaker, half = Parts(), TANNOY_SIZE / 2
    speaker.box((-half, PLATE_FOOT, -half), (half, 0.0, half), plain(CONSOLE))
    (x, z), radius, step, wide = TANNOY_SLOTS
    for k in range(-4, 5):
        long = math.sqrt(radius**2 - (k * step) ** 2)
        sheet_of(speaker, (x + k * step - wide / 2, z - long, x + k * step + wide / 2, z + long), 0.0006, plain(RADAR_PANEL_PAINT))
    sheet_of(speaker, TANNOY_LABEL, 0.0006, plain(WHITE))
    for spot in TANNOY_SCREWS:
        disc(speaker, spot, 0.0040, 0.0006, SCREW)
    alarm = Parts()
    alarm.box(*ALARM_BODY, plain(RED))
    for low, high, paint in ALARM_PARTS:
        alarm.box(low, high, plain(paint))
    spot, radius = ALARM_DISC
    disc(alarm, spot, radius, ALARM_BODY[1][1] + 0.0008, WHITE)
    return join([flat_panel("recorders"), speaker.soup().placed(on_slope(*TANNOY, OVER)), alarm.soup().placed(on_slope(*ALARM, 0.0))])


def dial_plate(picture):
    """A dial or an altimeter: a plate with round corners that carries its picture, with its keys."""
    side, radius, keys, deep = DIAL_FACES[picture]
    made, uv = Parts(), picture_over(SHEETS, picture, (side, side))
    made.loft([[(x, y, z) for x, z in corners_cut(side, side, radius)] for y in (-deep, 0.0)], IN_PICTURES, (False, True), uv)
    raised(made, keys, uv)
    return made.soup()


def wind_display():
    """A wind display's black housing with its three knobs."""
    made = Parts(DARK)
    framed(made, WIND, SCREEN)
    knobs = Parts()
    for x, z, radius, high in WIND_KNOBS:
        knob(knobs, (x, z), radius, high, BLACK if high > 0.003 else RED)
    knobs = knobs.soup()
    knobs.corners[..., 1] += WIND[2][1]
    return join([made.soup(), knobs])


def clock_plate():
    made, (wide, high) = Parts(), CLOCK
    made.box((-wide / 2, PLATE_FOOT, -high / 2), (wide / 2, 0.0, high / 2), plain(WHITE))
    for x, z, *more in CLOCK_KNOBS:
        knob(made, (x, z), *more)
    return made.soup()


def build_dials():
    """Wind displays, wind dials, altimeters and clocks."""
    made = [dial_plate(picture).placed(on_slope(slope, middle, over)) for picture, slope, middle, over in DIALS]
    for place in (on_slope(*row, OVER_WIND) for row in WINDS):
        made += [wind_display().placed(place), screen_in(place, "wind", *WIND_SCREEN)]
    for place in (on_slope(*row, OVER) for row in CLOCKS):
        made += [clock_plate().placed(place), screen_in(place, "clock", *CLOCK_SCREEN)]
    return join(made)


# ================================================================ devices on and under the desks
def build_radar_monitors():
    one, places = radar_monitor(DEVICE_PAINTS), [monitor_place(FRAME, MONITORS, name) for name in DEEP_RADARS]
    feet = [foot_of(FRAME, place, (RADAR_FOOT_HEAD, RADAR_FOOT), DESK, CONSOLE) for place in places]
    return join([*(one.placed(place) for place in places), *feet])


def build_all_office_monitors():
    sizes = [({name: MONITORS[name] for name in names}, shape) for names, shape in OFFICE]
    return join([build_office_monitors(FRAME, monitors, (), shape, DEVICE_PAINTS) for monitors, shape in sizes])


def closed_screen(cut, group):
    """One of the author's flat screens, closed behind."""
    name, boxes = CLOSED_BACKS[group]
    back = Parts()
    for low, high in boxes:
        back.box(low, high, plain(HOUSING))
    return join([finish(*cut.part(group)), back.soup().placed(monitor_place(FRAME, MONITORS, name))])


def build_flight_screen(cut):
    place = monitor_place(FRAME, MONITORS, CLOSED_BACKS["flight data screen"][0])
    return join([closed_screen(cut, "flight data screen"), foot_of(FRAME, place, (FLIGHT_FOOT_HEAD, FLIGHT_FOOT), DESK, CONSOLE)])


def build_info_screen(cut):
    """The information screen with eight plain keys in place of the author's, which bear signs."""
    keys, (field, front), half = Parts(), INFO_FRONT, INFO_KEY / 2
    sheet_of(keys, INFO_BAR, field, plain(INFO_PAINT))
    for x, z in INFO_KEYS:
        keys.box((x - half, field - 0.001, z - half), (x + half, front, z + half), plain(WHITE))
    return join([closed_screen(cut, "information screen"), keys.soup().placed(monitor_place(FRAME, MONITORS, FREE_ONE))])


def key_rows():
    """Top and foot of each row of the radar keys in their picture, in pixels."""
    top, foot = KEY_ROWS[0][0], KEY_ROWS[-1][1]
    return tuple(((far - top) / (foot - top) * KEY_SHEET[1], (near - top) / (foot - top) * KEY_SHEET[1]) for far, near in KEY_ROWS)


def radar_keyboards():
    """What the shared builder needs to know: the block of keys fills its picture, row by row."""
    keys = KeyPicture(left=0.0, wide=KEY_SHEET[0] / 10, size=KEY_SHEET, rows=key_rows())
    return RadarKeyboards(RADAR_KEYBOARD_PLACES, keys, ball_right=True)


def build_printers(cut):
    """The author's strip printers with a plain dark front, a slot, and a unit with the green window."""
    front, unit = Parts(), Parts()
    sheet_of(front, *PRINTER_FRONT, plain(DARK))
    sheet_of(front, *PRINTER_SLOT, plain(RADAR_PANEL_PAINT))
    unit.box(*PRINTER_UNIT, plain(RADAR_PANEL_PAINT))
    x, z, *more = PRINTER_KNOB
    knob(unit, (x, z), *more)
    front, unit, made = front.soup(), unit.soup(), [finish(*beside(cut, "strip printers", [(facing(FRAME, *row), PRINTER_ROOM) for row in PRINTERS]))]
    for middle, bearing in PRINTERS:
        place = facing(FRAME, middle, bearing, PRINTER_LEANS)
        made += [front.placed(facing(FRAME, middle, bearing)), unit.placed(place), screen_in(place, "printer", (0.0, 0.0), PRINTER_WINDOW)]
    return join(made)


def build_jack_panels():
    made, _, _ = panel(Front("jack panel", JACK, (JACK,), (), None), JACK_FOOT, SHEETS, BLACK)
    one = made.soup()
    return join([one.placed(place) for place in jack_places()])


def build_clipboard():
    """A board with round corners on the partition, and its clip: a bar on the paper and a lever that stands off."""
    made, face, (wide, high, radius), look = Parts(), Parts(), BOARD_SIZE, plain("#A98A66")
    rim, place = corners_cut(wide, high, radius), facing(FRAME, *CLIPBOARD)
    made.loft([[(x, y, z) for x, z in rim] for y in (BOARD_BACK, 0.0)], look, (False, False))
    face.face([(x, 0.0, z) for x, z in rim], look, (0, 1, 0))
    front = gridded(place.world(np.array(face.corners))[:, [0, 2, 1]], place, CLIPBOARD_GRID, look)
    metal = f"cab_metal {METAL}"
    made.box(*CLIP_BAR, metal)
    made.loft([[(x, y + d, z) for d, z in ((0, -half), (0, half), (CLIP_THICK, half), (CLIP_THICK, -half))] for x, y, half in CLIP_LEVER], metal)
    return join([made.soup().placed(place), front])


def build_papers():
    """Sheets on the desk, whose upper edge lies away from the reader."""
    made = []
    for picture, (x, y), size, bearing in PAPERS:
        sheet = upright_face(size, 0.0, IN_PICTURES, picture_over(SHEETS, picture, size))
        made.append(sheet.placed(facing(FRAME, (x, y, DESK + PAPER_OVER), bearing, 90.0)))
    return join(made)


def build_black_handset(cut):
    """The author's handset, and the unit beside it."""
    unit, room = flat_panel("handset unit"), (on_slope(*PANELS["handset unit"], OVER), HANDSET_UNIT_ROOM)
    return join([finish(*beside(cut, "black handset", [room]), CUT_TO["black handset"] - len(unit)), unit])


def build_copier(cut):
    """The author's copier. Through two slots in its front one saw the counter behind it."""
    (x0, z0, x1, z1), y = COPIER_SHEET, COPIER_SHEET_Y
    sheet = flat([(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)], "cab_plain", DARK, (0, -1, 0))
    return join([finish(*cut.part("copier")), sheet])


def build_sink(cut):
    """The author's sink with a sheet under its bowl, through whose slits one saw the dark of the cupboard."""
    (x0, y0, x1, y1), sink = SINK_SHEET, finish(*cut.part("sink"), CUT_TO["sink"] - 2)
    z = sink.corners[..., 2].min() - SINK_SHEET_UNDER
    return join([sink, flat([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], "cab_metal", SINK, (0, 0, 1))])


def build_small_things(cut):
    """The author's thermostat, light switch, label holder and hand cleaner, and a timer on the corner of a voice panel."""
    made, (wide, high, radius), before = Parts(), TIMER_SIZE, TIMER_BEFORE
    made.loft([[(x, y, z) for x, z in corners_cut(wide, high, radius)] for y in (0.0, before)], plain(PALE), (False, True))
    sheet_of(made, TIMER_DISPLAY, before + 0.0006, plain("#8E9AA6"))
    for spot in TIMER_KEYS:
        disc(made, spot, 0.0035, before + 0.0006, DARK)
    voice, (x, z) = voice_places()[TIMER_ON], TIMER_SPOT
    return join([finish(*cut.part("small things")), made.soup().placed(Place(voice.world((x, 0.0018, z)), voice.ways))])


# ================================================================ board, sill and casings
def build_board(left_out):
    """The upright wall between the desks and the sill, from the stair's floor up. left_out is the bearing of a side to leave out, or None."""
    rings, made = np.array([outline(FRAME, (*BOARD, z)) for z in BOARD_ROWS]), []
    for k, side in enumerate(SIDES):
        if side == left_out:
            continue
        start, end = rings[:, k - 1], rings[:, k]  # a corner lies between its side and the next
        count = max(1, round(np.linalg.norm(end[0] - start[0]) / SILL_PIECE))
        for one, two in pairwise(start + (end - start) * i / count for i in range(count + 1)):
            for low in range(len(BOARD_ROWS) - 1):
                made.append(flat([one[low], two[low], two[low + 1], one[low + 1]], "cab_plain", BOARD_PAINT, -ray(FRAME, side, 0)))
    return join(made)


def casing_places():
    """For each of our twelve posts the bearing it stands on, what its casing measures, and the way to the short side, 0 for a post that is upright.

    That way is 1 where the bearings fall toward the short side, and -1 where they rise.
    """
    corners = outline(FRAME, (*BOARD, 0.0))
    bearings = (AXIS - np.degrees(np.arctan2(corners[:, 1], corners[:, 0]))) % 360
    return [(b, CORNER_CASING, 1 if more else -1) for b, more in zip(bearings, FARTHER, strict=True)] + [(b, MIDDLE_CASING, 0) for b in SIDES[::2]]


def inside_level(points, long):
    """The part of a level convex face that lies within the outline with this half width."""
    for side, more in zip(SIDES, FARTHER, strict=True):
        points = clipped(points, ray(FRAME, side, 0), long + more)
    return points


def clipped(points, way, limit):
    """The part of a flat convex face that lies no farther along a way than a limit."""
    past, kept = [p @ way - limit for p in points], []
    for i, p in enumerate(points):
        j = (i + 1) % len(points)
        if past[i] <= 0:
            kept.append(p)
        if (past[i] <= 0) != (past[j] <= 0):
            kept.append(p + (points[j] - p) * past[i] / (past[i] - past[j]))
    return kept


def across(bearing):
    """The level way to the left of somebody who looks along a bearing."""
    out = ray(FRAME, bearing, 0)
    return np.array([-out[1], out[0], 0.0])


def build_casing(bearing, measures, short_side):
    """The box round one post, which leans as that does. Its head lies level with the sill's and ends where that begins.

    Its sides end at the board: what runs on behind it, close to the tower's wall, shows through that wall in the app as upright lines.
    """
    inner, wide, back = measures
    out, side = ray(FRAME, bearing, 0), across(bearing) * wide / 2
    plan = [back * out - side, inner * out - side, inner * out + side, back * out + side]
    lean = lambda z: across(bearing) * short_side * POST_LEAN * (POST_UPRIGHT - z) + [0, 0, z]
    head = SILL[-1][2]
    for (one, two), away in zip(pairwise(plan), (-side, -out, side), strict=True):
        for low, high in pairwise((*BOARD_ROWS[:-1], head)):
            face = [one + lean(low), two + lean(low), two + lean(high), one + lean(high)]
            yield flat(inside_level(face, BOARD[0] + CASING_PAST), "cab_plain", BOARD_PAINT, away)
    top = inside_level([p + lean(head) for p in plan], SILL[-1][0] + BEVEL)
    yield flat(top, "cab_plain", BOARD_PAINT, (0, 0, 1))


def build_sill(leave_out_side):
    """The board, the sill on it, in which our posts stand, and the casings round the posts under it."""
    left_out = SIDES[-1] if leave_out_side else None
    casings = [face for place in casing_places() for face in build_casing(*place)]
    return join([build_board(left_out), sill_ring(FRAME, SILL, BEVEL, SILL_PAINT, left_out), *casings])


# ================================================================ the whole
def build_devices(cut):
    """Every group of devices that is built anew or mended, by its name."""
    return {
        "voice panels": build_voice_panels(),
        "knob units": build_knob_units(),
        "radar knob panel": flat_panel("radar panel"),
        "runway lights panel": flat_panel("runway lights"),
        "visual range": build_visual_range(),
        "recorders": build_recorders(),
        "dials": build_dials(),
        "radar monitors": build_radar_monitors(),
        "office monitors": build_all_office_monitors(),
        "flight data screen": build_flight_screen(cut),
        "information screen": build_info_screen(cut),
        "radar keyboards": build_radar_keyboards(FRAME, radar_keyboards(), SHEETS, DEVICE_PAINTS),
        "flight data keyboard": build_flight_keyboard(FRAME, FLIGHT_KEYBOARD, WHITE),
        "keyboards and mice": build_keyboards_and_mice(FRAME, cut, COMPUTER_KEYS, SHEETS, CUT_TO["keyboards and mice"]),
        "orange radios": join([build_radio(FRAME, row, RADIO_FEET, DEVICE_PAINTS) for row in RADIOS]),
        "strip printers": build_printers(cut),
        "jack panels": build_jack_panels(),
        "clipboard": build_clipboard(),
        "papers": build_papers(),
        "black handset": build_black_handset(cut),
        "small things": build_small_things(cut),
        "copier": build_copier(cut),
        "sink": build_sink(cut),
        "lamps": join([build_lamps((row,), neck, CONSOLE) for row, neck in LAMPS]),
    }


def build(cut, leave_out_side):
    """Every group of the cab as finished triangles, by its name, and the picture of each monitor by its own."""
    made = build_devices(cut) | {"room": build_room(cut), "chairs": build_all_chairs(cut), "light gun": build_light_gun(cut)}
    made |= {"sill": build_sill(leave_out_side), "ceiling": join(ceiling_and_strip(FRAME, CEILING, STRIP_FOOT, CEILING_PAINT))}
    for name in cut.names:
        if name not in made:
            made[name] = finish(*cut.part(name), CUT_TO.get(name))
    standing = [soup for name, soup in made.items() if name not in ("chairs", "lamps", "ceiling", "light gun", "sill")]
    made["room"] = join([made["room"], *pegs(join(standing))])
    monitors = {name: build_monitor(FRAME, MONITORS, name, WHITE) for name in MONITORS}
    return {name: grained(laid(without_needles(once(soup)), TILES)) for name, soup in made.items()}, monitors


def without_needles(soup):
    """The triangles but for those narrower than NEEDLE."""
    long = np.linalg.norm(np.roll(soup.corners, -1, 1) - soup.corners, axis=2).max(1)
    return soup.only(2 * area(soup.corners) / long > NEEDLE)


def shade(groups, others):
    """The corner shading of all groups in their order. The wood is shaded as if the groups in FLAT were not there.

    A corner of the wood that a panel covers is dark, and would draw a wedge from under its edge. others are the corners of the monitors.
    """
    cab, flat_ones = join(groups.values()), np.concatenate([np.full(len(soup), name in FLAT) for name, soup in groups.items()])
    shading, wood = corner_shading(cab, others, tuple(MONITORS)), cab.material == "wood"
    about = np.concatenate([cab.corners[~wood & ~flat_ones], others])
    shading[wood] = corner_shading(cab.only(wood), about, tuple(MONITORS))
    return shading


# ================================================================ gates
def things():
    """What gate 13 counts: the place of each thing and, in its own axes, two corners of the box that some part of it fills."""
    ring, lens = np.array(FOOT_RING_BOX[:3]) / 2, np.array([LAMP_BODY[-2][1], 0.0, LAMP_BODY[-2][1]])
    office = lambda shape: ((-shape.outer[0], HUMP_BACK, -shape.outer[1]), (shape.outer[0], OFFICE_DEPTHS[1], shape.outer[1]))
    radar = (RADAR_OUTER[0], RADAR_DEPTHS[0], RADAR_OUTER[1]), (RADAR_OUTER[2], RADAR_DEPTHS[1], RADAR_OUTER[3])
    keys = (-TRAY[1][0], TRAY[0][1], TRAY[0][2]), (-TRAY[0][0], TRAY[1][1], BALL[2] + BALL_HIGH)
    voice = (VOICE_OUTER[0], VOICE_DEPTHS[0], VOICE_OUTER[1]), (VOICE_OUTER[2], VOICE_DEPTHS[2], VOICE_OUTER[3])
    return {
        "chairs": [(Place((x, y, FOOT_RING_BOX[3] + floor), np.eye(3)), (-ring, ring)) for x, y, floor, _ in CHAIRS],
        "lamps": [(along(row[:3], row[3:]), (-lens, lens)) for row, _ in LAMPS],
        "radar keyboards": [(facing(FRAME, *row), keys) for row in RADAR_KEYBOARD_PLACES],
        "office monitors": [(monitor_place(FRAME, MONITORS, name), office(shape)) for names, shape in OFFICE for name in names],
        "radar monitors": [(monitor_place(FRAME, MONITORS, name), radar) for name in DEEP_RADARS],
        "voice panels": [(place, voice) for place in voice_places()],
        "orange radios": [(facing(FRAME, foot, *looks), (RADIO_SIZE[0], (RADIO_SIZE[1][0], *RADIO_LIP[1][1:]))) for foot, looks in RADIOS],
        "jack panels": [(place, ((-JACK[0] / 2, JACK_FOOT, -JACK[1] / 2), (JACK[0] / 2, 0.0, JACK[1] / 2))) for place in jack_places()],
    }


def fronts():
    """What gate 5 looks at: the carpet, the ceiling, and the fronts under the desk on bearing 22.6."""
    out = ray(FRAME, SIDES[0], 0)
    return (
        ("straight down at 0, 0", (0, 0, EYE), (0, 0, -1), "carpet", lambda p: p[2], 0.0, 0.005),
        ("straight up at 0, 0", (0, 0, EYE), (0, 0, 1), "ceiling", lambda p: p[2], CEILING[2], 0.005),
        ("outward on bearing 22.6", (0, 0, 0.3), out, "wood", lambda p: math.hypot(p[0], p[1]), FRONT_22, 0.02),
    )


def gate_field(report, probe):
    """Nothing of the cab stands before the field, also under the angle from which gate_closed asks all round."""
    first, last = FIELD
    ups = np.arange(*FIELD_FREE, 0.5)
    bearings = [*range(first, 360), *range(last + 1)]
    free = {(b, u) for b, u in open_ways(probe, FRAME, (0, 0, EYE), ups) if b in bearings}
    met = sorted({(b, float(u)) for b in bearings for u in ups} - free)
    report.at_most(f"7 free toward the field, bearings {first} to {last} through north: rays that meet the cab", len(met), 0)
    if met:
        report.note("7 where toward the field, first forty", met[:40])


def gate_corner_sight(report, probe):
    """How far down the controller sees over the sill at a corner."""
    downs = np.arange(5.0, 20.0, 0.01)
    for bearing in CORNERS_BARE:
        met = next((d for d in downs if probe.hit((0, 0, EYE), ray(FRAME, bearing, -d)) is not None), 99.0)
        report.near(f"10 lowest free ray on bearing {bearing:.1f}, degrees down", met - 0.01, CORNER_FREE, 0.15)


def gate_casings(report, probe):
    """Before each post of our tower stands its casing, or what stands before that."""
    up = np.array([0, 0, CASING_LEVEL])
    for bearing, (inner, _, _), _ in casing_places():
        way = ray(FRAME, bearing, 0)
        reach = lambda start, way=way: float(np.hypot(*(probe.hit(up + start * way, way) or (np.full(3, 99.0),))[0][:2]))
        report.at_most(f"21 bearing {bearing:.1f}: how far out the cab is met", reach(0.0), inner + CASING_REACH)
        covered = min(abs(bearing - b) for b in COVERED) < 0.5
        report.near(f"21 bearing {bearing:.1f}: where its casing is met", reach(inner - COVERED_FROM if covered else 0.0), inner, CASING_REACH)


def gate_posts(report, probe):
    """No post of our tower shows under the sill beside its casing: from no place in the room does a ray reach the post's inner edges."""
    heights, bare = np.arange(*POST_Z, 0.05), []
    heights = heights[heights < SILL[-1][2] - 0.01]
    for bearing, _, short_side in casing_places():
        for far, sides in CORNER_POST if short_side else MIDDLE_POST:
            for z in heights:
                spot = far * ray(FRAME, bearing, 0) + (short_side or 1) * np.interp(z, POST_Z, sides) * across(bearing) + [0, 0, z]
                bare += [(round(float(bearing), 1), round(float(z), 2), eye) for eye in POST_EYES if not hidden(probe, np.array(eye, float), spot)]
    report.at_most("21 rays from the room that reach a post of our tower under the sill", len(bare), 0)
    if bare:
        report.note("21 which, first twenty: bearing, height, from where", bare[:20])


def hidden(probe, eye, spot):
    """Whether something of the cab stands before a place."""
    way = spot - eye
    return probe.hit(eye, way, float(np.linalg.norm(way))) is not None


def measure_cab(path, out):
    model = glb.Glb(path)
    report, probe = measure.Report(), Probe(model)
    groups, paints = (json.loads((out / name).read_text(encoding="utf-8")) for name in ("cab_groups.json", "cab_paints.json"))
    write_images(model, out)
    gate_size(report, model, groups, LIMITS)
    gate_materials(report, model)
    gate_faces(report, model)
    gate_winding(report, probe, fronts())
    gate_closed(report, probe, FRAME, OPENINGS)
    gate_field(report, probe)
    gate_place(report, model, FRAME, GLASS, ROOM)
    gate_sight(report, probe, FRAME, LONG_BARE, LONG_FREE)
    gate_sight(report, probe, FRAME, SHORT_BARE, SHORT_FREE)
    gate_corner_sight(report, probe)
    gate_casings(report, probe)
    gate_posts(report, probe)
    gate_monitors(report, probe, FRAME, MONITORS, FREE_ONE)
    gate_things(report, model, things())
    gate_light(report, model, tuple(MONITORS))
    gate_shading(report, model, paints, PICTURED)
    gate_pictures(report, np.load(out / "cab-photos.npz"), READ, ())
    here = Path(__file__).resolve()
    files = (here, here.with_name("cab_cut.py"), REPO / "scenery" / "KMRY" / "manifest.json")
    gate_words(report, model, {*MATERIALS, *MONITORS, *SCREEN_PICTURES}, out / NAMES, files)
    report.write(out / "cab_measures.json")
    return report


# ================================================================ stills (brief, "Stills")
LOW_SUN = views.turn_of(255, AXIS), 6
VIEWS = {
    "01_opens_day": seen(FRAME, 97.6, -4, 60),
    "01_opens_low": seen(FRAME, 97.6, -4, 60, light=LOW_SUN),
    "01_opens_night": seen(FRAME, 97.6, -4, 60, night=True),
    "01b_runway_day": seen(FRAME, 22.7, -4, 60),
    "01b_runway_night": seen(FRAME, 22.7, -4, 60, night=True),
    "02_desk_day": seen(FRAME, 22.7, -27, 60),
    "02_desk_night": seen(FRAME, 22.7, -27, 60, night=True),
    "06_chair": close(FRAME, (0.20, -1.40, 1.26), (1.26, -1.24, 0.5), 55, (1000, 1000)),
    "07_corner_338": close(FRAME, (1.50, -1.40, 1.70), (2.60, -2.50, 0.85), 75),
    "08_raised_corner": close(FRAME, (0.60, 0.40, 1.80), (1.70, 1.00, 0.90), 70),
    "08b_behind_it": close(FRAME, (2.90, 2.00, 1.85), (1.80, 0.80, 0.80), 80),
    "09_kitchen": close(FRAME, (0.10, 1.30, 1.80), (0.10, 3.00, 0.70), 80),
    "10_bearing_112": close(FRAME, (-1.70, -0.40, 1.70), (-3.10, -0.40, 0.80), 80),
    "10b_corner_068": close(FRAME, (-1.60, -1.60, 1.70), (-2.70, -2.60, 0.85), 75),
    "10c_stair": close(FRAME, (-0.60, 1.00, 1.80), (-2.70, 1.60, 0.30), 80),
    "12_plan": from_eye(FRAME) | {"eye": (0, 0, 2.7), "yaw": 0, "pitch": -90, "flat": 8.0, "size": (2000, 2000)},
}
VIEWS |= {f"03_turn_{int(b):03d}": seen(FRAME, b, -12, 62, (1200, 800)) for b in ((22.6 + 30 * k) % 360 for k in range(12))}
VIEWS |= {"03_turn_142_night": seen(FRAME, 142.6, -12, 62, (1200, 800), night=True)}
VIEWS |= {f"04_down_{b:03d}": seen(FRAME, b, -50, 80, (1200, 900)) for b in (0, 90, 180, 270)}
VIEWS |= {f"05_up_{b:03d}": seen(FRAME, b, 30, 80, (1200, 900)) for b in (67, 247)}
# Every device from half a metre, square to its face, and the backs of the office monitors.
NEAR = {f"voice_{k}": place for k, place in enumerate(voice_places())}
NEAR |= {f"knobs_{k}": on_slope(*row, OVER) for k, row in enumerate(KNOB_UNITS)}
NEAR |= {f"winds_{k}": on_slope(*row, OVER) for k, row in enumerate(WINDS)} | {f"clock_{k}": on_slope(*row, OVER) for k, row in enumerate(CLOCKS)}
NEAR |= {name.replace(" ", "_"): on_slope(*row, OVER) for name, row in PANELS.items()} | {"speaker": on_slope(*TANNOY, OVER)}
NEAR |= {name: monitor_place(FRAME, MONITORS, name) for name in MONITORS}
NEAR |= {f"printer_{k}": facing(FRAME, *row, 25.0) for k, row in enumerate(PRINTERS)}
NEAR |= {f"radar_keys_{k}": facing(FRAME, *row, 55.0) for k, row in enumerate(RADAR_KEYBOARD_PLACES)}
NEAR |= {"flight_keys": facing(FRAME, *FLIGHT_KEYBOARD, 55.0), "clipboard": facing(FRAME, *CLIPBOARD)}
NEAR |= {f"computer_keys_{k}": facing(FRAME, middle, bearing, 55.0) for k, (middle, (bearing, _)) in enumerate(COMPUTER_KEYS)}
NEAR |= {f"radio_{k}": facing(FRAME, foot, bearing, 35.0) for k, (foot, (bearing, _)) in enumerate(RADIOS)}
NEAR |= {f"jacks_{k}": place for k, place in enumerate(jack_places())} | {"lamp": along(LAMPS[2][0][:3], LAMPS[2][0][3:])}
VIEWS |= {f"14_near_{name}": close(FRAME, place.world((0, 0.5, 0)), place.point, 62, (900, 700)) for name, place in NEAR.items()}
KEPT = {  # what is DN's own and the room's corner beside it: an eye, and what it looks at
    "partition": ((0.85, -0.25, 1.35), (1.42, 0.33, 0.72)),
    "copier": ((-0.62, 2.05, 1.40), (-0.71, 2.62, 1.02)),
    "telephone": ((1.12, 0.75, 1.45), (1.50, 0.98, 1.10)),
    "extinguisher": ((-2.95, 1.10, 0.50), (-3.05, 0.62, 0.30)),
    "thermostat": ((-2.12, -2.12, 1.25), (-2.45, -2.46, 1.05)),
    "hand_cleaner": ((-1.55, 1.30, 0.75), (-2.00, 1.48, 0.60)),
    "light_switch": ((1.78, 0.85, 1.52), (1.87, 0.36, 1.41)),
    "pale_handset": ((0.61, -2.52, 1.22), (0.61, -2.87, 0.87)),
    "label_holder": ((-2.25, -1.52, 1.12), (-2.52, -1.75, 0.78)),
    "strip_holder": ((1.45, -2.72, 1.12), (1.88, -2.95, 0.92)),
    "sink": ((0.72, 2.58, 1.12), (0.81, 3.00, 0.76)),
    "light_gun": ((1.60, -0.98, 2.90), (1.99, -1.26, 3.08)),
}
VIEWS |= {f"14_near_{name}": close(FRAME, eye, target, 62, (900, 700)) for name, (eye, target) in KEPT.items()}
BACKS = {f"14_back_{name}": monitor_place(FRAME, MONITORS, name) for names, _ in OFFICE for name in names}
VIEWS |= {name: close(FRAME, at.world((0.25, -0.30, 0.35)), at.world((0, 0, -0.1)), 70, (900, 700)) for name, at in BACKS.items()}
VIEWS |= {f"11_outside_{b:03d}": outside(FRAME, b, 40.0, EYE) for b in (20, 110, 200, 290)}
VIEWS |= {f"11_outside_{b:03d}_night": outside(FRAME, b, 40.0, EYE, night=True) for b in (20, 200)}
VIEWS |= {"11_outside_far": outside(FRAME, 22, 300.0, 50.0 - CARPET_HEIGHT)}


def tower_on_our_axis(tower, path):
    """Writes a copy of the tower's GLB moved so that the cab's axis runs through its origin, about which the stills turn it."""
    raw = tower.read_bytes()
    size = struct.unpack("<I", raw[12:16])[0]
    tree, rest = json.loads(raw[20 : 20 + size]), raw[20 + size :]
    for i in tree["scenes"][0]["nodes"]:
        tree["nodes"][i]["translation"] = [0, 0, TOWER_OFF]  # a GLB's Z runs against the tower's own Y
    text = json.dumps(tree, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    path.write_bytes(raw[:8] + struct.pack("<II", 20 + len(text) + len(rest), len(text)) + raw[16:20] + text + rest)
    return path


def make(wanted, out):
    """Builds the cab from what cab_cut.py left, wrong on purpose where a gate is to be proved, and exports it."""
    views.clear_scene()
    groups, monitors = build(Cut(out / "cab-cut.npz", paint_of), wanted.leave_out_sill_side)
    if wanted.leave_out_a_lamp:
        lamps = groups["lamps"]
        groups["lamps"] = lamps.only(slice(len(lamps) // len(LAMPS), None))
    if wanted.share_a_monitor_material:
        one, two = list(monitors)[:2]
        monitors[one].material = monitors[two].material
    count = {name: len(soup) for name, soup in groups.items()} | {"monitors": sum(map(len, monitors.values()))}
    (out / "cab_groups.json").write_text(json.dumps(count, indent=1), encoding="utf-8")
    write_model(groups, monitors, out)


def write_model(groups, monitors, out):
    """Paints, shades and exports the cab and its monitors."""
    cab, images = join(groups.values()), draw_images(dict(np.load(out / "cab-photos.npz")))
    paints = sorted(set(cab.paint[np.isin(cab.material, ("cab_plain", "cab_metal"))].tolist()))
    (out / "cab_paints.json").write_text(json.dumps(paints), encoding="utf-8")
    made = [to_object("cab", cab, shade(groups, join(monitors.values()).corners), images, PAINTWORK)]
    made += [to_object(name, soup, np.ones((len(soup), 3)), images, PAINTWORK) for name, soup in monitors.items()]
    glb.export(made, out / "cab.glb")
    glb.slim(out / "cab.glb", plain=("cab_plain", "cab_metal"))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--views", default="")
    parser.add_argument("--tower", type=Path, default=REPO / "scenery" / "KMRY" / "tower.glb", help="our tower in the stills, with its second glass")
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
        tower = tower_on_our_axis(wanted.tower.resolve(), out / "tower-for-stills.glb")
        render(path, out, wanted.views.split(","), Stage(FRAME, tower, TOWER_AXIS, tuple(MONITORS), VIEWS))
    if wanted.install:
        if report.failed:
            raise SystemExit("not installed: a gate failed")
        install(path, report, MOD, FRAME)
        report.write(out / "cab_measures.json")
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
