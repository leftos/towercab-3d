"""Builds KSMF's tower cab from what cab_cut.py left of DN's: tower cab by DN, cut, repainted and fitted into the measured tower.

Run it through scripts/scenery/blender-job.ps1, after cab_cut.py has written its two files to the same --out, and with cab-names.txt laid beside it.
The numbers are the brief's, docs/modelling/briefs/ksmf-cab.md: D is measured on DN's file, T is our tower's, W is worked out from the two, C is
chosen there.
Cab coordinates are metres, Z up from the carpet, with the origin on the tower's axis and +X on compass bearing 214.

Built here: board, sill, ceiling, the stair's floor, the chairs, and every device, panel and plain machine in the tables below, with what it stands
on. All else is DN's, cut. Drawn here: every screen but the wind display, the papers, the landing system's front, the radar keys, wood, carpet and
ceiling. The other panels carry the photos of DN's that cab_cut.py kept.

--no-build --install puts the measured GLB into scenery/KSMF, after tower.py has put the tower there.
"""

import argparse
import json
import math
import sys
from itertools import pairwise
from pathlib import Path

import numpy as np

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
from common import glb, measure, textures, views
from common.cab_devices import (
    BALL,
    BALL_HIGH,
    BALL_PLATE_WIDE,
    FLIGHT_BODY,
    FLIGHT_WIDE,
    HUMP,
    HUMP_BACK,
    IN_PICTURES,
    KEY_PLATE,
    KEY_PLATE_WIDE,
    KEY_ROWS,
    OFFICE_BEVEL,
    OFFICE_DEPTHS,
    OFFICE_INNER,
    OFFICE_OUTER,
    RADAR_PANEL_PAINT,
    RADIO_LIP,
    RADIO_SIZE,
    WIDE_KEYS,
    WIDE_ROW,
    Chair,
    DevicePaints,
    Front,
    KeyPicture,
    OfficeShape,
    RadarKeyboards,
    block_under,
    build_chairs,
    build_flight_keyboard,
    build_keyboards_and_mice,
    build_office_monitors,
    build_printer,
    build_radar_keyboards,
    build_radio,
    chair_collars,
    foot_of,
    framed,
    panel,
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
    area,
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
    plates_round,
    ray,
    sill_ring,
    to_hex,
    to_object,
    upright_face,
)
from common.cab_screens import (
    AMBER,
    DIGIT_GROUND,
    DIGIT_RED,
    LandingPaints,
    LandingPanel,
    Sheet,
    Sheets,
    TilePaints,
    build_monitor,
    draw_all,
    draw_clearance,
    draw_desk,
    draw_flow,
    draw_info,
    draw_landing,
    draw_lights,
    draw_pictures,
    draw_radar,
    draw_screens,
    draw_tiles,
    draw_visual_range,
    fitted,
    monitor_place,
    picture_over,
    waves,
)
from common.mesh import normalised

# ================================================================ place
AXIS = 214.0  # bearing of +X (C)
EYE = 1.76  # 40.22 m above the ground (T)
CARPET_HEIGHT = 38.46  # above the tower's ground (C)
TOWER_AXIS = 46.0  # bearing of the tower model's own +X (T)
# Bearings of the middles of our tower's five sides, and how much farther from the axis than the first each stands (T).
SIDES, FARTHER = (28, 100, 172, 244, 316), (0.0,) * 5
FRAME = Frame(AXIS, (0, 0, EYE), CARPET_HEIGHT, SIDES, FARTHER)

# ================================================================ our tower round it (T)
GLASS = Glass(foot=(1.09, 3.70), lean=0.28, head=3.34)
# Half widths the cab stays within under the glass (brief, "Refitting"): up to the first height the wall stands back, from there the band leans out.
WALL_BACK, BAND = (0.24, 3.18), (3.54, 0.176)  # height and half width; half width at that height, and how much more for each metre over it
BARS, BARS_CLEAR = (0.25, 1.11), 3.40  # between these heights our tower's window bars stay out of this half width (T, C)

# ================================================================ board, sill and ceiling (brief, "Refitting"): half width and height (C)
# The board from the stair's floor up: our wall, the ledge over its head, then behind the desks up to the sill. Cut at carpet and desks too, for
# its shading.
BOARD = ((3.17, -0.72), (3.17, 0.0), (3.17, 0.24), (3.385, 0.24), (3.385, 0.73), (3.385, 1.07))
FLOOR_OUT = 2.40  # half width of the stair's floor: no more is seen of it, and an edge close behind our wall would show through as dashes (C)
BEVEL = 0.005  # of the sill's inner top edge
# From here on a level holds the half width twice, as the shared code reads it: for the sides that stand farther out too, of which there are none.
SILL = ((3.385, 3.385, 1.07), (3.685, 3.685, 1.07), (3.685, 3.685, 1.11), (3.385, 3.385, 1.11))
SILL_EDGE = 2  # which of these is its outer edge, close to our glass
CEILING, STRIP_FOOT = (4.05, 4.05, 3.38), (4.315, 4.315, 3.335)  # the edge of the ceiling, and where the strip that falls from it ends
TOP = 3.39  # nothing of the cab is higher
ROOM = Room(wall=3.69, sill=(SILL[SILL_EDGE][2], SILL[SILL_EDGE][0]), ceiling=CEILING[2], top=TOP)  # gate_wall holds what is lower more tightly

# ================================================================ the mod folder (brief, "Place")
# The cab's axis is the tower's own origin, so the tower's six places after the point are exact here.
VERSION, OTHERS_VERSION = "1.2.1", "1.1.0"  # with the cab, and what the newest of the airport's other scripts gives
AUTHOR = "TowerCab 3D. Tower cab by DN"
ENTRY = {
    "id": "cab",
    "role": "cab",
    "author": "DN",
    "modelFile": "cab.glb",
    "scale": 1,
    "position": {"lat": 38.6906133, "lon": -121.5910129, "height": CARPET_HEIGHT, "rotation": AXIS},
}
MOD = Mod(REPO / "scenery" / "KSMF", "KSMF", ENTRY, VERSION, OTHERS_VERSION, AUTHOR, camera_height=39.0)

# ================================================================ what the eye sees (brief, gates 5 to 8 and 10)
OPENINGS = Openings(
    down=10.4, down_beside=20.0, free=(-7.9, 16.2), up=20.3, lowest=2.85, beside=((1.5, 0), (-1.5, 0), (0, 1.5), (0, -1.5)), bearings=((0, 359),)
)
SIGHT = 10.0  # how far down the controller sees over the sill in the middle of every side, degrees (W)
FRONT_316 = 2.791  # metres from the axis to the fronts under the desk on bearing 316 (D)

# ================================================================ the sink's hole in the counter (D)
# Its corners in the plan, the first two on the side toward bearing 262. It is wider than the sink by 3 mm there and shows at the sink's cut corners.
SINK_HOLE = ((2.7121, 1.3490), (2.9905, 1.5995), (2.7371, 1.8810), (2.4588, 1.6305))
SINK_Z, SINK_UNDER, SINK_BEYOND = 0.730, (0.012,) * 4, 0.020  # 1 mm under the counter's top; how far a plate reaches in under the sink and out (C)

# ================================================================ the chairs: middle of the foot ring, bearing the sitter faces (D)
CHAIRS = ((-2.196, 0.583, 300.1), (-2.109, -0.363, 101.9), (-1.802, -1.721, 1.2), (0.703, -2.060, 297.1), (0.441, 2.167, 349.3))
MASTER, BLUE = 3, 0  # which of them is cut, and which has a pale blue seat and cushion
FOOT_RING_BOX = (0.511, 0.511, 0.022, 0.233)  # the foot ring's length, breadth and height, and the height of its middle
# The front of the lip that closes the desks' back edge, wood in the file but for one stretch: what of the wood lies whole between these heights and
# beyond this half width gets the board's paint (D).
LIP_Z, LIP_FROM = (0.728, 0.828), 3.28
# For the shading long edges are halved. Metres: up to which height, how far out (C).
LONG_LOW, LONG_WALLS = 1.60, 4.3
# Every plane of the wood and of the stair's walls from so many square metres on, whose faces lie so near to it and so square, is cut along a square
# grid in place of the author's fans of long triangles: the slopes of the consoles in steps of the first size, metres, all else of the second (C).
SLOPE_GRID, PLANE_GRID, PLANE_LEAST, PLANE_OFF, PLANE_SQUARE = 0.07, 0.21, 0.10, 0.0006, 0.99995
CLIPBOARD_GRID = 0.06  # the same for the clipboard's face (C)
SLOPING, LEVEL = 0.5, 0.999  # how far up a face looks that is no front any more, and one that lies level
# The desks round the room lie beyond this half width; the middle desk and the caps of the stair's parapets, all in one plane with them, within it.
# The middle desk looks to the first bearing. The caps lie clockwise of the second, in degrees anticlockwise from +X: the inner one within the first
# radius, and both in straight pieces, one of which looks to the third angle, and how far each next one is turned (D).
MIDDLE_DESK, MIDDLE_FACES, CAPS_FROM, CAPS = 1.90, 351.7, 44.5, (0.80, (15.6, 17.54), (2.35, 15.77))
LEDGE_OVER = 0.05  # metres over the desks: what of the middle desk lies level higher than this is the narrow ledge beside the stair (D)
# Groups that lie on the wood or touch it with little: the wood is shaded as if they were not there, or their edges would draw wedges (C).
FLAT = (
    *("runway lights panel", "radar knob panel", "visual range", "wind displays", "clocks", "broadcast", "landing system", "plates", "alarm"),
    *("trays", "jack strips", "pink labels", "lights screen", "papers", "speakers and knobs", "voice panels", "clipboard", "keyboards and mice"),
    *("radar keyboards", "large keyboards", "telephones", "handsets"),
)
# The black front of the middle desk's console: in the file it has a white slot and thin faces round two screws. One sheet stands for it: its plane, a
# point on it, its edges, left, foot, right and head of that point, then its screws and their radius (D).
MIDDLE_FRONT = ("middle front", (-1.306, 0.260, 0.785)), (-0.1586, -0.0540, 0.2543, 0.0405), ((-0.1273, 0.0115), (0.2151, 0.0107)), 0.0048
# The crack between the two consoles of the corner on bearing 352: on either side of it the foot and the head of the front, where the black edge
# ends, and the ridge (D). The strips over it reach so far past each side and lie so far before the faces, metres (C).
CRACK = (
    ((-2.5508, -2.1929, 0.7310), (-2.5508, -2.1929, 0.8251), (-2.5759, -2.1955, 0.8251), (-3.0759, -2.2467, 1.0686)),
    ((-2.5509, -2.1906, 0.7310), (-2.5509, -2.1906, 0.8251), (-2.5762, -2.1933, 0.8251), (-3.0759, -2.2467, 1.0686)),
)
CRACK_PAST, CRACK_BEFORE = 0.0030, 0.0004
# The seam across the slope of bearing 244, beside the corner on 208: the edges of the two consoles that meet there, each from its foot to the ridge.
# The second lies 1.8 mm lower than the first (D). How far the strip over it reaches past each edge, and from its farther one down to the second
# console; how far before the first console it lies, and how far its foot sinks into the second, metres (C).
SEAM = ((3.4315, 0.3601, 0.8251), (3.8666, 0.1080, 1.0688)), ((3.4366, 0.3606, 0.8251), (3.8717, 0.1085, 1.0688))
SEAM_PAST, SEAM_BEFORE = (0.0040, 0.0040, 0.0015), (0.0008, 0.0002)
# What lies hidden inside the boards of desks, middle desk and parapets, with an edge on theirs, where the app draws a row of dots (D): the level
# wooden faces at the foot of each board, by their heights, and the side of the parapet's wall inside its cap, by how far from the axis, how high and
# between which angles from +X it stands.
BOARD_FEET, FOOT_OFF = (0.6866, 0.6993), 0.0008
CAP_SIDE = (1.275, 1.310), (0.690, 0.732), (-90.0, CAPS_FROM)
WALL_HEAD_LOWER, OUTER_WALL = 0.005, 1.2  # metres the head of the stair's outer wall is let down inside them (C); it stands farther out than this
# A triangle narrower than this, in metres or in parts of its length, draws nothing, and Blender loses its normals on the way out (C).
NEEDLE, NEEDLE_TIP = 5e-5, 3e-4

# ================================================================ triangles (brief): budget of each group, and what it is cut to
BUDGET = {
    "chairs": 46_500,
    "radar monitors": 900,
    "surface monitor": 300,
    "radar keyboards": 3_300,
    "information screens": 700,
    "clearance screen": 100,
    "weather screen": 100,
    "office monitors": 2_700,
    "camera monitors": 900,
    "large keyboards": 3_600,
    "keyboards and mice": 700,
    "telephones": 8_000,
    "handsets": 1_800,
    "black handset": 1_600,
    "voice panels": 1_200,
    "speakers and knobs": 2_400,
    "orange radios": 1_000,
    "strip printer": 500,
    "copier": 600,
    "toaster oven": 400,
    "cooktop": 600,
    "sink": 3_000,
    "coffee machine": 4_000,
    "extinguisher": 900,
    "clipboard": 300,
    "defibrillator": 150,
    "fans": 3_000,
    "runway lights panel": 900,
    "radar knob panel": 800,
    "visual range": 900,
    "wind displays": 450,
    "clocks": 450,
    "broadcast": 750,
    "landing system": 700,
    "plates": 900,  # the brief's 500 for the plain plates and, of its 900 for alarm, silver box, fire panel and switch plate, the last three
    "alarm": 500,
    "trays": 400,
    "jack strips": 900,  # with the pink labels 1,200
    "pink labels": 300,
    "binders": 600,
    "lights screen": 2,
    "papers": 28,
    "room": 12_000,
    "sill": 600,  # with the ceiling 700
    "ceiling": 100,
    "monitors": 30,
    "pegs": 0,
}
# Of the 15,000: for the grid that the wood and the stair's walls are cut along for their shading, then for what has no row in the brief, the frame
# of the lights screen and the short bars that hold what stands off its neighbours.
RESERVE = {"room": 4_700, "lights screen": 40, "pegs": 240}
LIMITS = Limits(triangles=145_000, bytes=8_500_000, materials=22, images=14, pixels=1024, budget=BUDGET, reserve=RESERVE)
CUT_TO = {  # each one thing
    "chairs": 7_040,  # seat and back count with the number they had before they were rounded
    "telephones": 3_990,
    "handsets": 900,
    "black handset": 1_600,
    "keyboards and mice": 700,
    "sink": 3_000,
    "coffee machine": 4_000,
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
WHITE, DARK, METAL, SCREEN, SINK, POT = "#D9DAD8", "#2A2C2E", "#9A9C9E", "#14191C", "#B4B6B7", "#2A3338"
CONSOLE, HOUSING, PALE, BLACK, ORANGE = "#6A6C6E", "#838486", "#9EA3A6", "#232426", "#C8622A"
BOARD_PAINT = "#6A6C6E"  # of the board, and of the lip before it behind the desks
WOOD, STAIR, STAIR_FLOOR, TAN, DIAL, CREAM = "#634C40", "#BBBCBA", "#17191B", "#A59378", "#2B2C2D", "#CFC6B2"
CARPET, CEILING_PAINT, SILL_PAINT = "#2C3338", "#434547", "#575A5D"
CUSHION, RED, PINK = "#9DB3BA", "#A5292B", "#B98A8C"  # the first is that of the pale blue chair
MACHINE = "#A4A5A3"  # white in the file and large: in WHITE the copier and the binders would be the lightest things of the room (C)
CORD_PAINT = "#D8D5C8"  # of a pink handset, near that of its body (C)
BOWL, BLADE, FAN_METAL = "#B9BCBB", "#6B4A34", "#4B473B"  # of the fans; the last in the hue of DN's, no lighter than the desks (C)
FOOT_RING = ("#E1E1E1", "#FBFCF2")  # DN's two paints of a chair's foot ring
PLAIN = {  # DN's own plain paints by the hex his file stores (brief)
    "#C38E4D": WOOD,
    "#000000": BLACK,
    "#838383": HOUSING,
    "#686868": CONSOLE,
    "#FFFFFF": WHITE,
    "#FBFBFB": WHITE,
    "#FFF3E7": BOARD_PAINT,
    "#999999": PALE,
    "#BCBCBC": PALE,
    "#E7FFFF": CUSHION,
    "#FF0000": RED,
    "#C30000": RED,
    "#DA6666": RED,
    "#E8A2A2": PINK,
    "#EF4F85": PINK,
}
PLAIN_OF = {  # and where a group wants another
    ("copier", "#FFFFF8"): MACHINE,
    ("copier", "#FFFFFF"): MACHINE,
    ("binders", "#FFFFFF"): MACHINE,
    ("binders", "#FBFBFB"): MACHINE,
    ("room", "#FFFFFF"): WOOD,  # the bare sides of boards, which show as white lines at their joints
    ("handsets", "#FBFBFB"): PINK,  # a label
}
CLEAR = {"coffee machine": POT, "telephones": SCREEN}  # what stands for the see-through things that are built opaque
CHROMA_MOST, LIGHT_LEAST, LIGHT_MOST = 40.0, 25.0, 85.0  # what any other of his paints is held to (brief)
CHAIR = Chair(member=MASTER, middle=CHAIRS[MASTER][:2], faces=CHAIRS[MASTER][2], cushion=BLACK, post=HOUSING, most=CUT_TO["chairs"])
SEAT_TOP = 0.71  # metres: of the large shells of a chair the seat lies under this height, the back over it (D)
PICTURES = (  # first and last number of his pictures, and what stands for them: material and paint (brief, "Pictures")
    (10, 10, "cab_plain", STAIR),
    (96, 96, "cab_plain", WHITE),  # a binder's title, as 129: blank, in the paint of what it lies on
    (97, 97, "cab_plain", PALE),  # a maker's plate: the same
    (98, 98, "wood", WOOD),
    (99, 100, "cab_plain", PALE),
    (101, 101, "wood", WOOD),
    (128, 129, "cab_plain", WHITE),
    (289, 289, "cab_plain", WHITE),
    (294, 294, "cab_plain", CONSOLE),
    (295, 295, "carpet", CARPET),
    (330, 331, "cab_plain", BLACK),
    (335, 338, "cab_metal", METAL),
    (352, 355, "wood", WOOD),
    (376, 376, "cab_plain", SCREEN),
    (819, 819, "cab_plain", SCREEN),  # hidden behind the last, but for the proof without the swap
    (890, 890, "cab_plain", DARK),
)
# Beside the cut, never in the repo: the SHA-256 of each name of a person or maker that the gate looks for, in small letters, one a line.
NAMES = "cab-names.txt"

# ================================================================ the monitors (brief, "Monitors"; D)
# Middle; wide and high; the bearing it faces and how far it leans back, degrees.
MONITORS = {
    "monitor_008_clearance": ((-2.8117, -1.3475, 0.9270), (0.3272, 0.2616), (203.8, -1.0)),
    "monitor_020_weather": ((-2.7421, -0.6808, 0.8651), (0.2941, 0.2383), (219.8, 15.0)),
    "monitor_022_desk": ((-0.7421, -0.1573, 1.0417), (0.3307, 0.2768), (352.7, 0.0)),
    "monitor_027_flow": ((-2.7754, -0.3622, 1.0406), (0.3307, 0.2768), (223.6, 0.0)),
    "monitor_041_desk": ((-0.9823, 0.1166, 1.0417), (0.3307, 0.2768), (352.7, 0.0)),
    "monitor_043_surface": ((-0.5052, 0.0816, 0.9078), (0.4142, 0.3356), (258.4, 15.0)),
    "monitor_063_radar": ((-3.0304, 1.7040, 0.9464), (0.4320, 0.3240), (246.6, 7.3)),
    "monitor_073_info": ((-2.4614, 2.0071, 0.8910), (0.2919, 0.2259), (281.0, 0.0)),
    "monitor_080_cameras": ((-2.1339, 2.2335, 0.8649), (0.2844, 0.2380), (289.0, 9.3)),
    "monitor_094_cameras": ((-1.5017, 2.6544, 1.0072), (0.5384, 0.2321), (281.7, 0.0)),
    "monitor_104_cameras": ((-1.0347, 2.8047, 0.8835), (0.3307, 0.2768), (289.0, 0.0)),
    "monitor_250_lights": ((2.4452, -1.8065, 0.9379), (0.4672, 0.3391), (64.1, 64.1)),
    "monitor_304_radar": ((-0.0041, -2.7677, 0.9684), (0.4320, 0.3240), (184.0, 0.0)),
    "monitor_326_info": ((-1.0267, -2.5061, 0.8910), (0.2919, 0.2259), (143.1, 0.0)),
    "monitor_334_radar": ((-1.5577, -2.6545, 0.9868), (0.4320, 0.3240), (98.1, 8.9)),
}
FREE_ONE = "monitor_304_radar"  # nothing stands before it as seen from the eye
OFFICE = {name: MONITORS[name] for name in ("monitor_022_desk", "monitor_027_flow", "monitor_041_desk")}
OFFICE_SHAPE = OfficeShape(OFFICE_OUTER, OFFICE_INNER, neck=0.311)  # neck: how far under the middle of the screen their feet end (D)
# DN's stand with their heads turned on their feet: the turn of each foot about its neck, in degrees anticlockwise as seen from below.
OFFICE_FEET, OFFICE_NECK, OFFICE_FOOT_HEAD = {"monitor_022_desk": 132.0, "monitor_027_flow": 127.0, "monitor_041_desk": 278.5}, (0.0, -0.028), -0.302
# The housings of the flat monitors about the middle of the screen (D): outer and inner edge of the frame, left, foot, right and head; its back, its
# front and its ground, forward; its bevel. A front farther out than 1.5 mm hides a strip of the picture from the eye. Then what stands out behind,
# one step after the other: its edge, and how far forward it lies.
STEP = 0.001  # metres from the back of a frame to the foot of what stands on it, so that the face between them has a side it looks to (C)
HOUSINGS = {
    "radar": (
        ((-0.235, -0.212, 0.235, 0.180), (-0.216, -0.162, 0.216, 0.162), (-0.0345, 0.0015, 0.0), 0.001),
        (((-0.2224, -0.1405, 0.2201, 0.1545), -0.0345 - STEP), ((-0.2224, -0.1405, 0.2201, 0.1545), -0.0765)),
    ),
    "info": (
        ((-0.193, -0.160, 0.193, 0.160), (-0.1459, -0.1129, 0.1459, 0.1129), (-0.0514, 0.0032, 0.0), 0.002),
        (((-0.1795, -0.1319, 0.1795, 0.1466), -0.0514 - STEP), ((-0.1795, -0.1319, 0.1795, 0.1466), -0.0794)),
    ),
    "surface": (
        ((-0.2223, -0.1829, 0.2223, 0.1829), (-0.2071, -0.1678, 0.2071, 0.1678), (-0.0381, 0.0015, 0.0), 0.001),
        (((-0.1953, -0.0792, 0.1935, 0.1447), -0.0381 - STEP), ((-0.1953, -0.0792, 0.1935, 0.1447), -0.0762)),
    ),
    "weather": (
        ((-0.1578, -0.1299, 0.1578, 0.1299), (-0.1471, -0.1192, 0.1471, 0.1192), (-0.0271, 0.0015, 0.0), 0.001),
        (((-0.1387, -0.0562, 0.1373, 0.1027), -0.0271 - STEP), ((-0.1387, -0.0562, 0.1373, 0.1027), -0.0542)),
    ),
    "small camera": (
        ((-0.1556, -0.1325, 0.1556, 0.1325), (-0.1422, -0.1190, 0.1422, 0.1190), (-0.0097, 0.0052, 0.0), OFFICE_BEVEL),
        (((-0.0917, -0.0652, 0.0917, 0.0652), -0.0228),),
    ),
    "camera": (  # the frame of the office monitors
        ((-OFFICE_OUTER[0], -OFFICE_OUTER[1], *OFFICE_OUTER), (-OFFICE_INNER[0], -OFFICE_INNER[1], *OFFICE_INNER), OFFICE_DEPTHS, OFFICE_BEVEL),
        (((-HUMP[0], -HUMP[1], *HUMP), HUMP_BACK),),
    ),
    "wide camera": (((-0.280, -0.1268, 0.280, 0.1268), (-0.2692, -0.1161, 0.2692, 0.1161), (-0.014, 0.0015, 0.0), 0.001), ()),
    "lights": (((-0.2993, -0.2352, 0.2993, 0.2352), (-0.2337, -0.1697, 0.2337, 0.1697), (-0.003, 0.0209, 0.0), 0.003), ()),
}
# The feet of those that stand on nothing else: where one ends inside the housing, forward and up of the screen's middle, then half its size (C).
FLAT_FEET = {
    "monitor_043_surface": ((-0.050, -0.060), (0.090, 0.035)),
    "monitor_020_weather": ((-0.035, -0.040), (0.060, 0.022)),
    "monitor_080_cameras": ((-0.030, -0.095), (0.060, 0.025)),
    "monitor_104_cameras": ((-0.030, -0.100), (0.060, 0.025)),
}

# ================================================================ parts of single monitors (D), about the middle of the screen: right, forward, up
RADAR_KEYS, RADAR_LABEL = (-0.0580, -0.2016, 0.0550, -0.1846), (0.0713, -0.1983, 0.1553, -0.1823)  # dark keys; a blank plate
RADAR_KNOB = (0.1786, -0.1950), 0.0090, 0.0190  # where, its radius, how far it stands out
# The poles of the radar monitors, right and forward of the screen's middle, level, whatever way the screen leans.
RADAR_POLES = {"monitor_063_radar": (-0.1460, -0.3000), "monitor_304_radar": (-0.2580, -0.2823), "monitor_334_radar": (0.1394, -0.2143)}
POLE_FOOT, POLE_THIN, POLE_THICK = ((0.0, 0.089), (0.006, 0.089), (0.010, 0.083)), 0.0158, 0.0277  # height over the desk and radius; two radii
POLE_THICK_Z = (-0.100, 0.112)  # about the height of the screen's middle
ARM_WIDE, ARM_Z = 0.037, (-0.032, 0.046)
ARM_END, ARM_MOUNT = (0.0, -0.105), ((-0.050, -0.120, -0.050), (0.050, -0.070, 0.060))  # behind the screen; two corners of the block there (C)
INFO_KEYS, INFO_KEY = tuple((0.0016 + 0.026 * k, -0.137) for k in range(-2, 3)), (0.018, 0.0052)  # middles; a side, how far forward (C)
CLEARANCE_BACK = (  # the outline of the author's housing at its back, right and up; how far forward the new back lies
    *((-0.1931, 0.1562), (-0.1920, -0.1698), (-0.0961, -0.1780), (-0.0010, -0.1802), (0.0940, -0.1771), (0.1899, -0.1679), (0.1887, 0.1581)),
), -0.0245
CLEARANCE_GROUND = (-0.170, -0.137, 0.170, 0.137), -0.002  # a dark sheet behind the picture, whose hole in the author's frame is a little askew (C)
CLEARANCE_PLATE = (0.095, 0.050), 0.745  # half sizes of the plate it stands on, and the height of its head: the author's hangs 10 mm up (C)
WIDE_BACK = (  # the curved back of the widest camera monitor, seen from above: right and forward
    *((-0.280, -0.013), (-0.230, -0.0247), (-0.190, -0.0334), (-0.140, -0.0402), (-0.090, -0.0451), (0.0, -0.0490)),
    *((0.090, -0.0451), (0.140, -0.0402), (0.190, -0.0334), (0.230, -0.0247), (0.280, -0.013)),
)
WIDE_NECK, WIDE_NECK_HALF = ((-0.0614, -0.270), (-0.0713, -0.138), (-0.0490, 0.0), (-0.0793, 0.0104), (-0.1064, -0.0072), (-0.0812, -0.270)), 0.0268
WIDE_FOOT = ((-0.0855, -0.1113, -0.2762), (0.0900, 0.0084, -0.2676))

# ================================================================ what the devices stand on, and the slopes of the consoles
DESK = 0.731  # (D)
SLOPES = {  # outward normal, distance from the axis (D); then the upright fronts under the slopes
    "028": ((0.4340, 0.0426, 0.8999), -0.4745),
    "028, second": ((0.4336, 0.0463, 0.8999), -0.4760),
    "028, corner": ((0.4338, 0.0443, 0.8999), -0.4723),
    "316": ((0.0920, 0.4262, 0.8999), -0.4745),
    "316, second": ((0.0884, 0.4270, 0.8999), -0.4724),
    "244": ((-0.3773, 0.2186, 0.8999), -0.4730),
    "208": ((-0.3225, -0.2935, 0.8999), -0.4710),
    "middle": ((-0.3225, -0.2935, 0.8999), 1.0750),
    "028 front": ((0.9952, 0.0976, 0.0), -2.7670),
    "028 front, second": ((0.9943, 0.1063, 0.0), -2.7692),
    "316 front": ((0.2110, 0.9775, 0.0), -2.7639),
    "316 front, third": ((0.2096, 0.9778, 0.0), -2.7665),
    "244 front": ((-0.8652, 0.5014, 0.0), -2.7631),
    "middle front": ((-0.7396, -0.6730, 0.0), 0.7883),
}
OVER, PLATE_FOOT = 0.004, -0.005  # metres a plate's face lies over its slope, and its back behind its face
HOLE_PAST = 0.001  # the author let his panels into holes: metres a new one is larger than his on every side, so that no slit shows (C)

# ================================================================ voice panels (D), about the middle of the screen: right, up
VOICES = (  # that middle, and where it looks to
    ((-2.052, -2.576, 0.909), (136.4, 63.6)),
    ((-0.949, -2.968, 0.984), (136.4, 63.6)),
    ((0.636, -3.144, 0.904), (136.4, 63.6)),
    ((-1.142, 0.337, 0.897), (351.4, 64.3)),
    ((-2.937, -0.063, 0.895), (208.4, 64.3)),
    ((-3.047, 1.078, 0.895), (208.4, 64.3)),
)
VOICE_SCREEN = (0.190, 0.145)
VOICE_OUTER, VOICE_PLATE, VOICE_HOLE = (-0.1545, -0.1396, 0.1493, 0.1360), (-0.1326, -0.118, 0.1313, 0.1176), (-0.095, -0.0725, 0.095, 0.0725)
VOICE_DEPTHS, VOICE_LESS = (-0.1050, -0.012, 0.003), 0.002  # back, the rim's back, the front; the housing is so much smaller than the rim
VOICE_LINE, VOICE_LINE_WIDE = (-0.118, -0.092, 0.117, 0.104), 0.0016  # a fine pale line on the plate, on three sides of the screen
VOICE_SCREWS = ((-0.1412, -0.094), (0.1385, -0.099), (-0.1412, 0.107), (0.1385, 0.110))

# ================================================================ speakers and knob plates (D), about the middle of each speaker: right, up
SPEAKERS = (  # the slope; the middle; the knob plates about it, right, up and which knobs; whether one frame holds all three
    ("316", (-2.102, -2.802, 1.024), ((-0.1333, -0.012, "six"), (0.1317, -0.012, "four")), True),
    ("316, second", (-0.724, -3.092, 1.022), ((0.0, -0.179, "six"),), False),
    ("316", (0.593, -3.358, 1.014), ((-0.1333, -0.012, "six"), (0.1317, -0.012, "four")), True),
    ("middle", (-1.016, 0.539, 1.012), ((0.1363, -0.012, "six"),), False),
    ("028", (-3.136, -0.164, 0.995), ((0.1296, -0.012, "six"),), False),
    ("028", (-3.297, 0.997, 1.025), ((-0.1333, -0.012, "six"), (0.1317, -0.012, "four")), False),
)
PLATE, PLATE_RIM, SPEAKER_PLATE = (0.1184, 0.1400), 0.0030, (0.0, -0.012)  # wide and high; its black edge; the middle of the speaker's own
PLATE_KNOBS = {  # right, up, radius, and how far its pointer is turned from upright, clockwise
    "six": (
        *((-0.0260, -0.0380, 0.0127, -15.0), (0.0277, -0.0380, 0.0127, 20.0), (-0.0260, 0.0148, 0.0127, -35.0), (0.0277, 0.0148, 0.0127, 5.0)),
        *((-0.0257, 0.0456, 0.0079, 15.0), (0.0277, 0.0456, 0.0077, -20.0)),
    ),
    "four": (
        *((-0.0240, 0.0150, 0.0127, 30.0), (0.0260, 0.0150, 0.0127, -10.0)),
        *((-0.0240, 0.0463, 0.0079, 5.0), (0.0260, 0.0463, 0.0077, -30.0)),
    ),
}
KNOB_HIGH, KNOB_LARGE, KNOB_SIDES = 0.0166, 0.010, 10  # metres; one with a smaller radius than this has two sides fewer and no shoulder
GRILLE_R, GRILLE_SIDES, SPEAKER_JACKS = 0.0413, 20, ((-0.0288, -0.0494), (0.0316, -0.0491))
SPEAKER_FRAME, SPEAKER_FRAME_BACK = (-0.2106, -0.0956, 0.2059, 0.0741), 0.002  # the one frame, and how far its face lies behind that of the plates
SPEAKER_SCREWS = tuple((x, z) for x in (-0.2043, 0.0010, 0.1996) for z in (-0.0905, 0.0672))

# ================================================================ panels that carry a picture (D), about the middle of each
# By the name of the picture: wide and high; raised keys, left, foot, right, head and height; knobs, right, up, radius, height and paint.
KEYS_RAISED = (0.0090, 0.0043)  # keys that are out, and those that are pressed
FACES = {
    "runway lights": (
        (0.2790, 0.2210),
        (
            *((-0.0923 + 0.0208 * k, 0.0570, -0.0721 + 0.0208 * k, 0.0764, KEYS_RAISED[k in (1, 5, 7)]) for k in range(9)),
            *((-0.0932 + 0.0217 * k, 0.0223, -0.0721 + 0.0217 * k, 0.0417, KEYS_RAISED[k == 1]) for k in range(3)),
            *((-0.0932 + 0.0217 * k, -0.0132, -0.0721 + 0.0217 * k, 0.0062, KEYS_RAISED[k == 2]) for k in range(3)),
            *((0.0524 + 0.0216 * k, foot, 0.0734 + 0.0216 * k, foot + 0.0176, KEYS_RAISED[k == 0]) for foot in (0.0232, -0.0123) for k in range(2)),
        ),
        ((0.0425, 0.0991, 0.0087, 0.0096, BLACK), (-0.0381, 0.1005, 0.0036, 0.0063, "#3C9A44")),
    ),
    "radar panel": (
        (0.3350, 0.0870),
        (
            *((left, 0.0146, left + 0.0146, 0.0297, 0.0035) for left in (-0.1608, -0.1394)),
            *((left, foot, left + 0.0147, foot + 0.0151, 0.0035) for foot in (0.0146, -0.0014, -0.0174) for left in (-0.1148, -0.0991)),
            *((left, -0.0172, left + 0.0145, -0.0019, 0.0035) for left in (-0.1580, -0.1423)),
        ),
        (),
    ),
    "visual range": (
        (0.2370, 0.1620),
        ((-0.0545, -0.0800, 0.0545, -0.0065, 0.0061), (0.0555, -0.0610, 0.1030, -0.0345, 0.0061)),
        (
            *((-0.0937, -0.0351, 0.0076, 0.0128, BLACK), (-0.0688, -0.0543, 0.0078, 0.0128, BLACK)),
            *((-0.0670, -0.0346, 0.0048, 0.0090, PALE), (-0.0912, -0.0528, 0.0031, 0.0047, PALE)),
        ),
    ),
    "broadcast unit": (
        (0.1980, 0.1010),
        tuple(
            (x - 0.0067, z - 0.0065, x + 0.0067, z + 0.0065, 0.0030)
            for x, z in ((0.0490, 0.0210), (0.0490, -0.0010), (0.0730, 0.0210), (0.0730, -0.0010), (0.0730, -0.0228))
        ),
        ((0.0230, 0.0207, 0.0070, 0.0075, HOUSING), (0.0230, -0.0010, 0.0070, 0.0075, HOUSING)),
    ),
    "broadcast switch": (
        (0.0920, 0.1350),
        tuple((x - 0.0068, z - 0.0066, x + 0.0068, z + 0.0066, 0.0030) for x in (-0.0166, 0.0120) for z in (0.0212, -0.0050, -0.0300)),
        (),
    ),
    "recorder": (
        (0.0760, 0.0990),
        tuple((x - 0.0040, -0.0208, x + 0.0040, -0.0066, 0.0018) for x in (-0.0192, -0.0104, 0.0097, 0.0189)),
        ((-0.0165, 0.0109, 0.0050, 0.0081, BLACK),),
    ),
    "landing": ((0.2790, 0.1910), (), ((-0.0432, -0.0426, 0.0090, 0.0110, BLACK),)),
}
PANELS = {  # by group: the picture, the slope, the middle, and the small screen on it
    "runway lights panel": (("runway lights", "244", (1.663, -3.095, 0.928), None),),
    "radar knob panel": (("radar panel", "244", (2.908, -1.083, 0.968), None),),
    "visual range": (("visual range", "316", (1.158, -3.341, 0.937), "range"), ("visual range", "028, corner", (-2.964, -2.440, 1.026), "range")),
    "broadcast": (
        ("broadcast unit", "028, second", (-2.987, -2.068, 1.021), None),
        ("broadcast unit", "028", (-2.946, 0.823, 0.854), None),
        ("broadcast switch", "028, second", (-2.857, -2.047, 0.959), None),
        ("recorder", "028, second", (-3.009, -1.879, 1.019), None),
    ),
    "landing system": (
        ("landing", "244", (2.258, -2.394, 1.008), "digits 35L"),
        ("landing", "244", (2.093, -2.297, 0.916), "digits 17L"),
    ),
}
SCREEN_ON = {  # the small screens: right and up of the panel's middle; wide and high
    "range": ((0.0, 0.0265), (0.196, 0.050)),
    "digits 35L": ((-0.0672, 0.0600), (0.061, 0.030)),
    "digits 17L": ((-0.0672, 0.0600), (0.061, 0.030)),
    "wind": ((0.0, 0.0032), (0.156, 0.113)),
    "clock": ((-0.0114, 0.0010), (0.102, 0.024)),
}
RADAR_OVER, RADAR_FOOT = 0.010, -0.008  # the radar knob panel stands farther out than the others, in a black frame let into the slope
RADAR_FRAME = (-0.1898, -0.0597, 0.1864, 0.0628), (-0.015, -0.007)  # its edge; its back and its front, forward of the panel's face
# The twelve double knobs: middles right, middles up; radius and height of the wide one, and of the one on it; how many sides each has.
DOUBLE_KNOBS = ((-0.0572, -0.0159, 0.0250, 0.0657, 0.1071, 0.1485), (0.0214, -0.0220)), (0.0079, 0.0157, 10), (0.0054, 0.0268, 7)
RADAR_SLIDER = (-0.1451, -0.0353, -0.1198, -0.0231), 0.0070

# ================================================================ wind displays and clocks (D)
WIND = (-0.1001, -0.0782, 0.1001, 0.0782), (-0.0785, -0.0538, 0.0785, 0.0602), (-0.0140, 0.0040, 0.0), 0.002  # as framed takes a screen
WINDS, OVER_WIND = (("028", (-3.276, 0.632, 1.034)), ("316", (-2.480, -2.713, 1.016)), ("316", (0.260, -3.305, 1.021))), 0.012
WIND_KNOBS = ((-0.0752, -0.0662, 0.0064, 0.0060, BLACK), (0.0753, -0.0660, 0.0064, 0.0060, BLACK))  # as in FACES
WIND_LAMP = (0.0002, -0.0662), 0.0031
CLOCKS = (("028", (-3.268, 0.188, 1.043)), ("316", (1.116, -3.509, 1.025)), ("316", (-2.776, -2.680, 1.029)))
CLOCK, CLOCK_FRONT = (0.2300, 0.0720), ((-0.0950, -0.0157, 0.0950, 0.0161), 0.0016)  # the plate; the clock's own front on it, how far out
CLOCK_WINDOW = -0.0644, -0.0128, 0.0416, 0.0148
CLOCK_KNOBS = ((-0.0820, 0.0011, 0.0048, 0.0096, BLACK), (-0.0680, -0.0032, 0.0032, 0.0096, BLACK), (0.0533, -0.0020, 0.0032, 0.0096, BLACK))
CLOCK_LAMP = (0.0676, 0.0068), 0.0020

# ================================================================ jack strips and pink labels in the consoles' front edges (D)
JACKS = (  # one lies on its slope
    ("028 front", (-2.832, 0.556, 0.770)),
    ("028 front", (-2.882, 1.0936, 0.7683)),
    ("316 front", (-2.059, -2.380, 0.776)),
    ("316 front", (-1.856, -2.425, 0.7786)),
    ("316, second", (-0.705, -2.827, 0.888)),
    ("316 front", (0.768, -2.985, 0.7832)),
    ("316 front", (1.216, -3.086, 0.783)),
    ("middle front", (-1.306, 0.260, 0.770)),
)
JACK, JACK_ENDS, JACK_END = (0.2036, 0.0420), (0.0938, 0.1018), 0.0034  # wide and high; the pale piece at each end, from where to where; how far out
JACK_FIELDS, JACK_LINE = ((-0.0506, -0.0110, -0.0032, 0.0102), (0.0091, -0.0110, 0.0561, 0.0102)), 0.0012  # white lines round two jacks each
JACK_HOLES, JACK_RINGS = ((-0.0416, -0.0005), (-0.0122, -0.0005), (0.0180, -0.0005), (0.0474, -0.0005)), (0.0064, 0.0044)  # rim and hole
JACK_SCREWS = tuple((x, z) for x in (-0.0978, 0.0978) for z in (-0.0155, 0.0155))
PINKS = (("028 front", (-2.844, 0.872, 0.774)), ("028 front, second", (-2.587, -1.735, 0.784)), ("316 front, third", (0.458, -2.925, 0.784)))
PINK_LABEL, PINK_ENDS, PINK_END = (0.1405, 0.0430), ((-0.0702, -0.0550), (0.0585, 0.0702)), 0.0080
PINK_OVAL = tuple((x, z) for x, z in ((0.0051, -0.004), (0.0110, -0.010), (0.0444, -0.010), (0.0504, -0.004), (0.0504, 0.003), (0.0444, 0.009)))
PINK_OVAL += ((0.0110, 0.009), (0.0051, 0.003))
PINK_JACKS, PINK_RINGS = ((0.0162, -0.0008), (0.0387, -0.0008)), (0.0058, 0.0040)
PINK_SWITCH = (-0.0297, -0.0018), (0.0060, 0.0160, 8), (0.0036, 0.0270, 6)  # where; radius, how far out and sides of its body and of its lever

# ================================================================ plain plates (D): slope, middle, wide and high, paint
# Then what stands on each: boxes, left, foot, right, head, height and paint, those lower than FLAT_BOX as sheets; and knobs as in FACES.
FLAT_BOX = 0.002
PLATES = {
    "over the board": (
        *("244", (2.109, -2.679, 1.011), (0.286, 0.157), TAN),
        ((-0.0940, 0.0204, 0.0084, 0.0442, 0.0137, DARK), (-0.1154, 0.0204, -0.0935, 0.0442, 0.0090, DARK)),
        ((0.0690, -0.0311, 0.0190, 0.0137, BLACK), (0.1087, 0.0428, 0.0063, 0.0175, PALE)),
    ),
    "control box": (
        *("244", (2.000, -2.898, 1.017), (0.140, 0.119), DARK),
        ((-0.0600, -0.0500, 0.0600, 0.0500, 0.0120, BLACK), (-0.0160, 0.0180, -0.0080, 0.0260, 0.0135, ORANGE)),
        ((0.0020, -0.0140, 0.0098, 0.0240, DARK),),
    ),
    "box beside it": (*("244", (1.883, -3.095, 1.015), (0.127, 0.133), DARK), ((-0.0540, -0.0570, 0.0540, 0.0570, 0.0120, BLACK),), ()),
    "lock": (*("244", (1.831, -3.212, 1.022), (0.030, 0.030), BLACK), (), ((0.0, 0.0, 0.0090, 0.0030, PALE),)),
    "blue box": (*("244", (2.956, -1.253, 1.019), (0.140, 0.146), DARK), ((-0.0550, 0.0480, 0.0550, 0.0640, 0.0010, PALE),), ()),
    "strip under the knobs": (*("244", (2.776, -1.122, 0.910), (0.144, 0.040), TAN), (), ()),
    "keys": (
        *("244", (2.708, -1.085, 0.873), (0.124, 0.119), TAN),
        (
            *((x - 0.008, -0.009, x + 0.008, 0.007, 0.006, WHITE) for x in (-0.030, 0.026)),
            *((x - 0.008, -0.043, x + 0.008, -0.027, 0.006, paint) for x, paint in ((-0.032, DARK), (-0.005, DARK), (0.023, RED))),
        ),
        (),
    ),
    "two knobs": (
        *("244", (2.806, -1.380, 0.985), (0.051, 0.243), TAN),
        (),
        ((0.0064, -0.0507, 0.0098, 0.0140, BLACK), (0.0064, 0.0673, 0.0098, 0.0140, BLACK)),
    ),
    "raised box": (*("244", (2.811, -0.898, 0.871), (0.212, 0.086), DARK), ((0.0360, -0.0320, 0.0910, 0.0230, 0.0180, TAN),), ()),
    "dark one": (*("244", (2.609, -1.255, 0.873), (0.079, 0.094), DARK), (), ()),
    "small one": (*("244", (2.653, -1.189, 0.875), (0.070, 0.059), TAN), (), ()),
    "rocker": (*("244", (2.862, -1.319, 0.994), (0.030, 0.044), TAN), ((-0.0080, -0.0100, 0.0080, 0.0080, 0.0060, BLACK),), ()),
    "switch plate": (*("244", (3.350, -0.503, 1.005), (0.078, 0.127), PALE), ((-0.0224, -0.0460, 0.0224, 0.0460, 0.0320, BLACK),), ()),
    "corner, long": (
        *("208", (3.665, 0.751, 1.038), (0.486, 0.090), TAN),
        ((-0.1350, -0.0180, -0.0600, 0.0, 0.0010, PALE), (0.1650, -0.0300, 0.2200, 0.0280, 0.0030, DARK)),
        ((0.0980, 0.0, 0.0098, 0.0150, BLACK),),
    ),
    "corner, large": (
        *("208", (3.502, 0.731, 0.974), (0.294, 0.175), TAN),
        (),
        tuple((x, 0.0240, 0.0140, 0.0166, BLACK) for x in (-0.0637, 0.0085, 0.0760)),
    ),
    "corner, speaker": (  # its slots fill a circle
        *("208", (3.419, 0.551, 0.885), (0.172, 0.171), TAN),
        tuple(
            (-half, z - 0.0025, half, z + 0.0025, 0.0010, DARK)
            for half, z in ((math.sqrt(0.036**2 - (0.0095 * k) ** 2), 0.010 + 0.0095 * k) for k in range(-3, 4))
        ),
        (),
    ),
    "corner, dark": (*("208", (3.331, 0.690, 0.899), (0.122, 0.116), DARK), (), ()),
    "corner, dark, upper": (*("208", (3.689, 0.563, 0.986), (0.124, 0.111), DARK), (), ()),
    "corner, dark, small": (*("208", (3.473, 0.450, 0.870), (0.037, 0.046), DARK), (), ()),
    "drawer lock": (*("244 front", (1.422, -3.043, 0.791), (0.125, 0.068), CONSOLE), ((-0.0040, -0.0160, 0.0040, 0.0040, 0.0160, HOUSING),), ()),
    "socket": (*("316 front, third", (0.314, -2.895, 0.778), (0.125, 0.068), WHITE), ((-0.0200, -0.0138, 0.0228, 0.0145, 0.0010, DARK),), ()),
}

# ================================================================ fire panel, silver box, dark board, ribbed trays (D)
FIRE, FIRE_OVER = ("244", (3.409, -0.206, 0.971)), 0.016
FIRE_SHAPE = (-0.1520, -0.1947, 0.1520, 0.1947), (-0.0828, -0.1313, 0.0800, 0.1346), (-0.0170, 0.0, -0.0050), 0.003  # as framed takes a screen
FIRE_KNOB = 0.1080, 0.0100, 0.0095, 0.0120, BLACK
SILVER = "028", (-3.0747, 0.7739, 0.9478)
SILVER_BOX, SILVER_HIGH = (-0.0415, -0.0680, 0.0415, 0.0680), 0.050
SILVER_KNOBS = ((0.0005, 0.0036, 0.0098, 0.0033, RED), (0.0008, -0.0250, 0.0098, 0.0033, PALE), (0.0006, 0.0338, 0.0098, 0.0010, WHITE))
BOARD_PLATE = "244", (1.869, -2.655, 0.903)
BOARD_SIZE, BOARD_PAPER = (0.501, 0.311, 0.038), (0.290, 0.205)  # wide, high and the radius of its corners; the sheet on it
TRAYS = (
    ("028", (-2.984, 0.261, 0.916)),
    ("028, corner", (-2.748, -2.212, 0.925)),
    ("316", (-2.294, -2.501, 0.907)),
    ("316", (-2.496, -2.458, 0.907)),
)
TRAY_WIDE, TRAY_EDGES = 0.2037, (-0.1611, *(-0.1177 + 0.0277 * k for k in range(11)))  # the edges between its ribs, from the lowest up
TRAY_RIB = 0.0326, 0.0240  # how far a rib's lower and its upper edge stand over the slope

# ================================================================ papers on the desk (D), each 1 to 2 mm wider than the hole the author's lay in
# Picture; X and Y of the middle; wide and high; the bearing it is read from.
PAPERS = (
    ("paper plan", (0.9685, -2.9063), (0.701, 0.243), 136.0),
    ("paper plan", (-2.0234, -2.2391), (0.199, 0.278), 136.0),
    ("paper table", (-2.2950, -2.1389), (0.132, 0.132), 136.0),
    ("paper table", (-2.1656, -2.1555), (0.103, 0.140), 136.0),
    ("paper table", (-2.3548, -2.2492), (0.214, 0.075), 136.0),
    ("paper table", (0.1357, -2.6461), (0.161, 0.147), 136.0),
    ("paper table", (-2.2103, -2.2824), (0.088, 0.110), 136.0),
    ("paper table", (-2.4562, -2.0650), (0.053, 0.094), 136.0),
    ("paper table", (-2.4069, -2.1038), (0.059, 0.109), 136.0),
)
PAPER_OVER, PAPER_STEP = 0.002, 0.0001  # metres the first lies over the desk, and each next one under the one before, for two overlap a little (C)

# ================================================================ clipboard, cooktop and toaster oven (D)
CLIPBOARD = (-1.4807, 0.1865, 0.731), (352.4, 90.0)
CLIP_BOARD, CLIP_THICK = (0.2112, 0.2985, 0.012), 0.0035  # wide, high and the radius of its corners
CLIP_BAR = (-0.0747, 0.0030, 0.1130), (0.0763, 0.0110, 0.1290)
CLIP_LEVER, CLIP_SHEET = ((0.0220, 0.1230, 0.0560), (0.0110, 0.1370, 0.0330), (0.0050, 0.1575, 0.0090)), 0.0015  # out, up, half as wide; how thick
COOKTOP = (2.0878, 2.1991, 0.731), (352.5, 90.0)
COOKTOP_RIM, COOKTOP_FIELD = (0.4250, 0.5570, 0.045), (0.3990, 0.5310, 0.034)  # wide, high and the radius of the corners
COOKTOP_HIGH, COOKTOP_PAINT = (0.0191, 0.0159), "#8F9498"  # over the desk
BURNERS = ((0.0551, -0.0857, 0.1030, 0.0065), (-0.0459, 0.1487, 0.0675, 0.0045))  # right, up, radius of the outermost ring, half as wide as a ring
BURNER_TURNS, BURNER_SIDES, BURNER_HIGH, BURNER_HUB = 3, 16, 0.0060, 0.26  # rings; sides of each; how high; the hub, in parts of the radius
TOASTER = (1.740, 2.610, 0.731), 349.0
TOASTER_WIDE, TOASTER_BACK = (-0.2364, 0.2357), -0.1295
TOASTER_FRONT = ((0.1200, 0.0064), (0.1226, 0.0560), (0.1190, 0.1150), (0.1037, 0.1856), (0.0865, 0.2247), (0.0712, 0.2416))  # forward and up
TOASTER_WINDOW = (-0.2100, 0.1300), (0.0300, 0.0560, 0.1150, 0.1780)  # its sides, and the heights at which it is bent
TOASTER_HANDLE = (-0.1800, 0.1000), (0.1860, 0.1950), (0.0180, 0.0270)  # its ends, foot and head, and how far before the front
TOASTER_KNOBS = 0.1770, (0.1650, 0.1100, 0.0550), (0.0145, 0.0170)  # right; up; radius and how far out
TOASTER_FEET, TOASTER_FOOT = tuple((x, y) for x in (-0.2100, 0.2100) for y in (-0.1050, 0.0950)), 0.0110

# ================================================================ keyboards (D): the middle of the key plate's foot, and the bearing it looks to
RADAR_KEYBOARD_PLACES = (((-2.889, 1.549, DESK), 249.5), ((-1.470, -2.381, DESK), 132.5), ((0.480, -2.772, DESK), 138.5))
BALL_ASIDE = 0.0175  # metres the ball's plate stands farther right of the keys here than in the shared module
KEY_SHEET = (512, 480)  # pixels of the picture of the radar keys, which the block of keys fills
LARGE_KEYBOARDS = (((-2.598, -1.294, DESK), 206.0), ((-0.649, -2.491, DESK), 140.5), ((-2.262, 1.865, DESK), 281.0), ((-1.411, 2.236, DESK), 281.0))
COMPUTER_KEYS = (((-1.106, -0.166, 0.746), (352.8, 86.8)),)  # the middle of the dark top

# ================================================================ telephones and handsets (D): DN's own first, then where its copy stands
# A point on each; the bearing it looks to, how far it leans back, how far it is rolled to the left. Then two corners about that point.
TELEPHONES = ((-2.8100, -1.7200, 0.8800), (208.3, 64.16, 0.0)), ((-0.9135, 0.6311, 1.0828), (3.07, 85.37, 9.32))
TELEPHONE_BOX = (-0.1048, -0.0223, -0.0880), (0.0998, 0.0873, 0.1372)
TELEPHONE_FOOT = (-0.012, 0.100), (0.050, 0.018)  # behind the console of the middle desk, on whose edge the copy rests: as foot_of takes it (C)
HANDSETS = ((-2.9900, 0.6200, 0.8800), (208.3, 64.16, 0.0)), ((-0.8594, -2.7105, 0.8428), (133.3, 64.16, 0.0))
HANDSET_BOX = (-0.0765, -0.0008, -0.1338), (0.0800, 0.0436, 0.1372)
CORD = (  # the middle of the first one's curled cord, from under its body to its side; the author's sank into the console (D, raised)
    *((-0.0254, 0.0196, -0.0352), (-0.0205, 0.0200, -0.0510), (-0.0078, 0.0150, -0.0610), (0.0034, 0.0125, -0.0744), (0.0095, 0.0125, -0.0917)),
    *((0.0060, 0.0125, -0.1105), (-0.0106, 0.0125, -0.1223), (-0.0300, 0.0125, -0.1243), (-0.0487, 0.0125, -0.1202), (-0.0615, 0.0125, -0.1050)),
    *((-0.0670, 0.0125, -0.0800), (-0.0667, 0.0125, -0.0520), (-0.0643, 0.0125, -0.0250), (-0.0600, 0.0125, -0.0010), (-0.0540, 0.0130, 0.0170)),
    *((-0.0400, 0.0140, 0.0300),),
)
CORD_STEP, CORD_SIDES, CORD_CURLED = 0.0088, 5, (0.034, 0.262)  # metres from ring to ring; between how far along it the cord is curled
CORD_THICK, CORD_THIN = (0.0092, 0.0062), 0.0024  # radii: of the curls in turn, and of the plain ends

# ================================================================ orange radios (D, moved as the brief says) and strip printer (D)
RADIOS = (  # the foot of the back edge; where it looks to and leans back; the height its handle stands on
    ((-3.2355, -1.1392, 0.7939), (213.7, 21.7), DESK),
    ((3.1525, -1.1696, 1.0126), (64.5, 34.3), 1.095),  # nothing: its body lies in the console's ridge, and its handle is folded up under it
)
HANDLE_SHORT = 0.0025  # what the shared radio is told less: its handle ends 1 to 2 mm over the height it is given
RADIO_BLOCK = ((-3.165, -1.139), (0.100, 0.025), (DESK, 0.830))  # under the first, before the lip: middle, half sizes, foot and head (C)
PRINTER = ((-2.6375, -0.9394, 0.382), 204.3)  # the middle of its front, under it by what the shared module measures from

# ================================================================ fire alarm (D), and the bracket of the extinguisher (C)
ALARM = "244", (3.154, -0.388, 0.904)
ALARM_BODY = (-0.0434, -0.003, -0.0563), (0.0434, 0.018, 0.0563)  # two corners, right, forward from the slope and up
ALARM_PARTS = (  # two corners and paint: the dark bar, the handle's bar and its stem
    ((-0.0313, 0.017, 0.0170), (0.0313, 0.0215, 0.0300), BLACK),
    ((-0.0313, 0.017, 0.0030), (0.0313, 0.0240, 0.0140), HOUSING),
    ((-0.0080, 0.017, -0.0300), (0.0080, 0.0240, 0.0035), HOUSING),
)
ALARM_DISC = (0.0007, 0.0460), 0.0089  # the white dial
BRACKET = (3.3740, 0.4245, 0.0), 352.0  # a point of the console's front behind the extinguisher, and the bearing that looks to
BRACKET_PARTS = (  # a plate between the front and the bottle, and a lip under the bottle: two corners
    ((-0.0340, -0.004, 0.330), (0.0170, 0.016, 0.530)),
    ((-0.0285, -0.004, 0.2690), (0.0115, 0.070, 0.2805)),
)

# ================================================================ the fans (D), from the ceiling down: height and radius
FANS = ((-1.353, 1.811), (1.717, -2.975))
FAN_SIDES = 16
FINIAL = ((-0.466, 0.004), (-0.455, 0.013), (-0.443, 0.023), (-0.434, 0.022))
FAN_BOWL = (
    *((-0.436, 0.019), (-0.427, 0.045), (-0.416, 0.071), (-0.404, 0.092), (-0.387, 0.113)),
    *((-0.366, 0.128), (-0.347, 0.1353), (-0.336, 0.1355), (-0.323, 0.120)),
)
FAN_BODY = (  # motor, rod, and the cup at the ceiling
    *((-0.326, 0.110), (-0.324, 0.122), (-0.290, 0.119), (-0.272, 0.127), (-0.255, 0.138), (-0.241, 0.1435)),
    *((-0.236, 0.158), (-0.224, 0.157), (-0.216, 0.148), (-0.213, 0.036), (-0.200, 0.026), (-0.167, 0.0225)),
    *((-0.161, 0.012), (-0.066, 0.012), (-0.057, 0.052), (-0.046, 0.0636), (-0.032, 0.075), (-0.017, 0.082), (0.003, 0.0858)),
)
BLADES, BLADE_FIRST, BLADE_Z, BLADE_LEAN = 5, 18.0, (-0.314, -0.304), 0.12  # how many; degrees; foot and head; how much higher for each metre across
BLADE_OUTLINE = (  # along and across; its root ends inside the motor
    *((0.112, 0.028), (0.158, 0.055), (0.656, 0.067), (0.672, 0.040), (0.672, -0.040), (0.656, -0.067), (0.158, -0.055), (0.112, -0.028)),
)
IRON = 0.158, 0.027, (-0.326, -0.313)  # the round plate that holds a blade: how far out, its radius, foot and head

# ================================================================ pictures: where each lies (brief)
PLACES = {  # left, top, wide, high in pixels of its sheet
    "radar panel": (6, 6, 768, 199),
    "recorder": (786, 6, 152, 200),
    "radar keys": (6, 218, *KEY_SHEET),
    "runway lights": (530, 218, 480, 380),
    "landing": (530, 610, 352, 240),
    "broadcast switch": (894, 610, 118, 174),
    "paper table": (894, 796, 96, 68),
    "computer keys": (6, 710, 488, 148),
    "visual range": (6, 870, 216, 148),
    "broadcast unit": (234, 870, 288, 148),
    "paper plan": (534, 870, 222, 148),
    "voice": (6, 6, 330, 253),
    "wind": (6, 271, 220, 160),
    "clock": (348, 6, 158, 37),
    "range": (348, 55, 158, 40),
    "digits 35L": (348, 107, 100, 49),
    "digits 17L": (348, 168, 100, 49),
    "printer": (348, 229, 158, 63),
}
SHEETS = Sheets(PLACES, on_screens=("voice", "wind", "clock", "range", "digits 35L", "digits 17L", "printer"), pictures=1024, screens=512)
# ================================================================ what is on them (brief, "Pictures")
READ = (94, 134, 137, 298, 329, 331, 360, 418)  # the only pictures of DN's that cab_cut.py may open
PHOTO_OF = {
    "radar panel": 94,
    "broadcast switch": 134,
    "broadcast unit": 137,
    "recorder": 329,
    "computer keys": 331,
    "runway lights": 360,
    "visual range": 418,
}
WIND_PHOTO = 298
SCREEN_PICTURES = {"radar": 1024, "info": 1024}  # pixels a side
SCREEN_PICTURES |= dict.fromkeys(("surface", "clearance", "flow", "desk", "weather", "cameras", "lights"), 512)
TOWER_NAME, TOWER_NAME_ROOM, TOWER_NAME_HIGH = "SACRAMENTO ATCT", (0.470, 0.092, 0.752, 0.180), 29  # its field on the shared picture; pixels
# Bearing and metres of both ends from the tower: 17R/35L, 17L/35R (W).
RUNWAYS = (((334.8, 2047), (228.6, 1160)), ((27.6, 2065), (129.5, 1240)))
RUNWAY_ROOM = (0.10, 0.20, 0.75, 0.85)
RANGE_LINES, LANDING_NUMBERS, DIGITS_HIGH = ("17R 6500", "17L 6500"), ("35L", "17L"), (54, 1.1)  # the digits' height and width, as the shared ones

# The radar map, in parts of the picture from the left and the top, off DN's picture 379 (D, good to 0.01). The screen is 4 by 3, so what is round on
# it is so many times as high as wide in the square picture.
RADAR_LINE, RADAR_ROUND, RADAR_DASH = 3.0, 4 / 3, (0.012, 0.010)  # pixels; that; how long a dash and the gap after it are (C)
RADAR_FULL, RADAR_HALF = "#FFFFFF", "#808080"  # how bright: the lines, and the circles
RADAR_CIRCLES = (0.498, 0.449), (0.098, 0.197, 0.297, 0.397, 0.497)
RADAR_COURSES = (  # dashed, from where to where, and how far along them their cross strokes lie, in parts of each
    ((0.488, 0.435), (0.538, 0.705), (1.0,)),
    ((0.506, 0.432), (0.555, 0.700), (1.0,)),
    ((0.633, 0.020), (0.682, 0.455), (0.35, 0.70)),
    ((0.640, 0.675), (0.560, 0.980), (0.35, 0.70)),
    ((0.793, 0.585), (0.945, 0.357), (0.35, 0.70)),
)
RADAR_STROKE, RADAR_CROSS, RADAR_RING, RADAR_TICK, RADAR_SQUARE = 0.015, 0.020, 0.008, 0.006, 0.006  # long; wide; radius; long; half a side
RADAR_CROSSES = (
    *((0.278, 0.388), (0.440, 0.592), (0.792, 0.275), (0.731, 0.593), (0.024, 0.762), (0.048, 0.927)),
    *((0.221, 0.870), (0.959, 0.258), (0.624, 0.105), (0.276, 0.027), (0.407, 0.027)),
)
RADAR_RINGS = ((0.506, 0.357), (0.634, 0.437), (0.250, 0.560), (0.291, 0.692), (0.370, 0.740), (0.760, 0.967))
RADAR_SQUARES = ((0.571, 0.629), (0.448, 0.692), (0.669, 0.731))
RADAR_TARGETS = ((195, 390), (635, 325), (640, 690), (420, 250), (770, 600))  # pixels

# The surface radar, north up: its ground, the runways, taxiways and blocks; how wide the first two are and how far a taxiway lies inside its runway,
# pixels; the part of the height the runways fill; how much wider than high its screen is, by which the picture is narrower.
SURFACE_PAINTS = ("#0E1719", "#59615F", "#3F4745", "#4A5A5F", "#A0A09C")  # the last is that of the targets
SURFACE_LINES, SURFACE_HIGH, SURFACE_ROUND = (12.0, 3.0, 26.0), 0.86, 0.4142 / 0.3356
SURFACE_BLOCKS = ((342, 133, 105, 110), (279, 213, 140, 110), (0, 0, 48, 48))  # Terminal B, garage, tower: bearing, metres off, wide, high (C)
SURFACE_TARGETS, SURFACE_TARGET = ((133, 120), (159, 250), (190, 345), (353, 400), (300, 345)), 3  # pixels; half a side (C)

# The weather screen, in parts of its side (C): ground, frame, name, bars, the bars at its foot, the lines of the empty table.
WEATHER_PAINTS = ("#0A1430", "#3C5CA0", "#A89A30", "#8FA0A4", "#4C8C98")
WEATHER_FRAME, WEATHER_NAME = (0.05, 0.14, 0.95, 0.90), ("SACRAMENTO", (0.05, 0.03, 0.95, 0.12), 30)
WEATHER_COLUMNS, WEATHER_ROWS, WEATHER_LONG = ((0.09, 0.46), (0.53, 0.91)), (0.19, 0.55, 6), (0.09, 0.565, 0.91, 0.605)
WEATHER_TABLE, WEATHER_FOOT = (0.55, 0.65, 0.91, 0.86), tuple((0.05 + 0.185 * k, 0.93, 0.21 + 0.185 * k, 0.97) for k in range(5))

CAMERA_SEAM = 6  # pixels between the four fields of the camera monitors
CAMERA_GREYS = ("#2E3234", "#3E4345", "#505557", "#62686A", "#7A7F80")

# The front of the landing system, in the pixels of San Jose's photo, 900 by 900 (D), whose words this one bears. No maker's name and no plate.
LANDING_PHOTO, LANDING_SIZE = 900, (512, 256)  # and the units the shared drawing lays it out on
LANDING_FRAMES = ((378, 278, 760, 454), (378, 476, 760, 796), (146, 384, 330, 576), (144, 616, 350, 796))
LANDING_WORDS = (  # left, top, height, words
    (289, 46, 41, "ILS REMOTE STATUS"),
    (206, 324, 26, "RUNWAY"),
    (200, 432, 26, "NORMAL"),
    (212, 480, 26, "ALARM"),
    (200, 528, 26, "BYPASS"),
    (206, 668, 26, "TEST"),
    (206, 736, 26, "SILENCE"),
    (706, 320, 26, "OFF"),
    (404, 362, 26, "LOCALIZER"),
    (394, 410, 26, "GLIDESLOPE"),
    (518, 486, 26, "ON"),
    (706, 486, 26, "OFF"),
    (452, 528, 26, "DME"),
)
LANDING_LAMPS = (  # right, down, which paint: off, on, a push button
    *((x, 176, int(x == 627)) for x in (433, 530, 627, 725)),
    *((x, y, int(x == 530)) for y in (375, 422) for x in (530, 627, 725)),
    *((x, y, int((x, y) == (530, 540))) for y in (540, 588, 635, 714, 762) for x in (530, 725)),
    *((298, y, 0) for y in (444, 492, 540)),
    *((183, y, 2) for y in (337, 543, 680, 748)),
)
LANDING_PAINTS = LandingPaints(  # brown, buff and brass, as Oakland's; the lamp that is on, green
    ground="#2B1F12", ink="#B59B72", screw="#8A6C40", lamps=(("#46351F", 5.0), ("#B2DC22", 9.0), ("#CDB995", 7.0))
)

# Papers (C): their white is WHITE. The plan: what it draws its runways in, how thick, and where, in parts of the sheet; its frame; its three bars.
PLAN_INK, PLAN_THICK, PLAN_ROOM, PLAN_FRAME = "#3A3C3E", (5.0, 3.0), (0.09, 0.14, 0.91, 0.72), 0.03
PLAN_BARS = tuple((0.62, top, right, top + 0.035) for top, right in ((0.76, 0.93), (0.825, 0.86), (0.89, 0.90)))
TABLE_INK, TABLE_ROWS, TABLE_COLUMNS, TABLE_ROOM = "#8F9498", 5, 6, (0.09, 0.14, 0.93, 0.92)
PAPER_WIDE = 2.2  # a sheet so many times as wide as high shows its picture twice, side by side; one higher than wide shows it turned (C)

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
WOOD_SIZE, WOOD_SEED = (512, 1024), 748  # pixels
# The grain is two sets of streaks, fine and broad: the shortest and the longest wave across, the shortest along, pixels, and the share of each.
# No wave is longer than 7 cm across, so that nothing in it can be told again from one tile to the next (C).
WOOD_GRAIN = (((2.5, 9.0), 240.0, 0.80), ((9.0, 80.0), 600.0, 0.55))
WOOD_WAVE, WOOD_BEND = ((200.0, 512.0), 700.0), 3.0  # the waves in which the streaks bend, and how many pixels
WOOD_DEPTH = 0.105  # how much lighter and darker than its paint it gets, in sRGB: 4 L* up and down
PICTURED = (*TILES, "wood", "pictures")  # their colour is their picture's, so their vertex colour holds the shading alone
PAINTWORK = Paintwork(MATERIALS, (SCREEN, 0.80), tuple(MONITORS), PICTURED)
DEVICE_PAINTS = DevicePaints(
    console=CONSOLE, housing=HOUSING, white=WHITE, dark=DARK, black=BLACK, metal=METAL, screen=SCREEN, orange=ORANGE
)


def paint_of(picture, colour, alpha, group):
    """The material and the paint (hex) that stand for one of DN's."""
    if group == "sink":
        return "cab_metal", SINK
    if alpha < 1:
        return "cab_plain", CLEAR[group]
    if picture >= 0:
        return next((m, h) for low, high, m, h in PICTURES if low <= picture <= high)
    stored = to_hex(textures.to_srgb(colour))
    if group == "chairs" and stored in FOOT_RING:
        return "cab_metal", METAL
    return "cab_plain", PLAIN_OF.get((group, stored)) or PLAIN.get(stored) or held(colour, CHROMA_MOST, (LIGHT_LEAST, LIGHT_MOST))


# ================================================================ DN's parts
def build_room(cut):
    """What is no thing of its own: carpet, desks, consoles, fronts, middle desk, stair with its parapets and gate, and what closes it."""
    corners, looks = without_middle_front(*cut.part("room"))
    wood = f"wood {WOOD}"
    hidden = inside_a_board(corners) & (np.char.find(looks, WOOD) >= 0)  # the backs of boards bear the wood's paint under other names
    corners, looks = corners[~hidden], looks[~hidden]
    outer = (looks == plain(STAIR))[:, None] & (np.hypot(corners[..., 0], corners[..., 1]) > OUTER_WALL)
    corners[..., 2] -= WALL_HEAD_LOWER * (outer & (np.abs(corners[..., 2] - DESK) < 0.002))
    looks = np.where((looks == wood) & on_the_lip(corners), plain(BOARD_PAINT), looks)
    corners, looks, planes = level_planes(corners, looks)
    level = np.char.startswith(looks, "carpet") & (np.ptp(corners[..., 2], axis=1) < 0.002)
    split, split_looks = halved(corners[~level], np.where(looks[~level] == wood, plain(WOOD), looks[~level]), LONG_LOW, LONG_WALLS)
    made = [finish(split, np.where(split_looks == plain(WOOD), wood, split_looks)), *planes, middle_front(), *over_the_crack(), over_the_seam()]
    made.append(flat(outline(FRAME, (FLOOR_OUT, FLOOR_OUT, BOARD[0][1])), "cab_plain", STAIR_FLOOR, (0, 0, 1)))
    made += plates_round(SINK_HOLE, SINK_Z, SINK_UNDER, SINK_BEYOND, ("wood", WOOD))
    heights = corners[level][:, 0, 2].round(2)
    made += [build_carpet(corners[level][heights == z], CARPET) for z in np.unique(heights)]
    return join(made)


def inside_a_board(corners):
    """Which triangles lie hidden inside a board: level ones at its foot that look up, and the side of the parapet's wall in its cap."""
    x, y, z = np.moveaxis(corners, 2, 0)
    up = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])[:, 2] > 0
    foot = up & np.any([(np.abs(z - high) < FOOT_OFF).all(1) for high in BOARD_FEET], axis=0)
    ranges = zip((np.hypot(x, y), z, np.degrees(np.arctan2(y, x))), CAP_SIDE, strict=True)
    return foot | np.all([(v > low) & (v < high) for v, (low, high) in ranges], axis=(0, 2))


def middle_front_place():
    """Where the black front of the middle desk's console stands, and two corners of the flat box its faces lie in."""
    (slope, point), (left, foot, right, head), *_ = MIDDLE_FRONT
    low, high = (left - PLANE_OFF, -PLANE_OFF, foot - PLANE_OFF), (right + PLANE_OFF, PLANE_OFF, head + PLANE_OFF)
    return on_slope(slope, point, 0.0), (low, high)


def without_middle_front(corners, looks):
    """The room without the author's faces of that front."""
    gone = inside(corners, *middle_front_place())
    return corners[~gone], looks[~gone]


def middle_front():
    """That front as one sheet with two screws."""
    made, (_, edges, screws, radius) = Parts(), MIDDLE_FRONT
    sheet_of(made, edges, CRACK_BEFORE, plain(BLACK))
    for spot in screws:
        disc(made, (spot, radius), 2 * CRACK_BEFORE, plain(PALE), 10)
    return made.soup().placed(middle_front_place()[0])


def over_the_crack():
    """Strips over the crack between two consoles: black on their front and its edge, wood on the slope."""
    one, two = (np.array(line) for line in CRACK)
    out, up = -normalised(np.append((one[2] - one[1])[:2], 0.0)), np.array([0.0, 0.0, 1.0])
    past = CRACK_PAST * normalised(np.append((two[1] - one[1])[:2], 0.0))
    one, two = one - past, two + past
    for k, (material, paint) in enumerate((("cab_plain", BLACK), ("cab_plain", BLACK), ("wood", WOOD))):
        before = CRACK_BEFORE * normalised(np.cross(two[k] - one[k], one[k + 1] - one[k]))
        before = before if before @ (out + up) > 0 else -before
        yield flat([p + before for p in (one[k], two[k], two[k + 1], one[k + 1])], material, paint, out + up)


def over_the_seam():
    """A strip of wood level with the higher console, and its side down to the lower one, both lit as the slope and with its grain."""
    (one, two), (past, past_low, down), (before, into) = (np.array(edge) for edge in SEAM), SEAM_PAST, SEAM_BEFORE
    normal = normalised(np.array(SLOPES["244"][0]))
    over = np.cross(normal, normalised(one[1] - one[0]))
    drop = (one[0] - two[0]) @ normal
    lines = one - past * over + before * normal, two + past_low * over + (drop + before) * normal, two + (past_low + down) * over - into * normal
    strip = join([flat([a[0], b[0], b[1], a[1]], "wood", WOOD, normal) for a, b in pairwise(lines)])
    strip.normals[:] = normal
    return strip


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
    caps = on_a_cap(corners, way[:, 2])
    waiting, gone, made = np.isin(looks, (f"wood {WOOD}", plain(STAIR))) & ~caps, np.zeros(len(corners), bool), []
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
    """One plane as sheets cut along a grid. The desks round the room fall into one for each side of the tower, mitred where two of them meet."""
    parts = [(corners, looking(corners[0, 0], normal))]
    if on_desk(corners, normal[2])[0]:
        middle = in_the_middle(corners)
        parts = [(corners[middle], facing(FRAME, corners[0, 0], MIDDLE_FACES, 90.0))]
        parts += [(in_sector(corners[~middle], side), facing(FRAME, corners[0, 0], side, 90.0)) for side in SIDES]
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


def on_desk(corners, up):
    """Which triangles lie at the height of the desks. up is how far each looks up."""
    return (np.abs(corners[..., 2] - DESK).max(1) < 0.002) & (up > LEVEL)


def in_the_middle(corners):
    """Which triangles lie on the middle desk or at the stair, and not on the desks round the room."""
    return half_widths(FRAME, corners.mean(1)).max(1) < MIDDLE_DESK


def on_a_cap(corners, up):
    """Which triangles are the wooden caps of the stair's parapets."""
    spots = corners.mean(1)
    turned = np.degrees(np.arctan2(spots[:, 1], spots[:, 0]))
    return on_desk(corners, up) & in_the_middle(corners) & (turned > -90) & (turned < CAPS_FROM)


def in_sector(corners, side):
    """What of some triangles lies nearer to one side of the tower than to any other, as triangles."""
    made, own = [], ray(FRAME, side, 0)
    for points in corners:
        points = list(points)
        for other in SIDES:
            if other != side and points:
                points = clipped(points, ray(FRAME, other, 0) - own)
        made += [(points[0], points[i], points[i + 1]) for i in range(1, len(points) - 1)]
    return np.array(made).reshape(-1, 3, 3)


def clipped(points, way):
    """What of a convex face does not lie farther along a way than the axis."""
    made = []
    for one, two in zip(points, [*points[1:], points[0]], strict=True):
        a, b = one @ way, two @ way
        made += [one] if a <= 0 else []
        made += [one + (two - one) * a / (a - b)] if a * b < 0 else []
    return made


def grained(soup):
    """The same triangles with the places of the wood in its picture: the grain runs up fronts, and along the edge of slopes and desks."""
    mine = soup.material == "wood"
    if not mine.any():
        return soup
    corners, uv = soup.corners[mine], soup.uv.copy()
    face = normalised(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]))
    up, way = face[:, 2], np.tile([0.0, 0.0, 1.0], (len(face), 1))
    way = np.where(np.abs(up)[:, None] > SLOPING, np.cross(way, face), way)
    level = np.abs(up) > LEVEL
    way[level] = level_grain(corners[level], up[level])
    along = normalised(way - (way * face).sum(1, keepdims=True) * face)
    across = np.cross(along, face)
    uv[mine] = np.stack([np.einsum("nij,nj->ni", corners, w) for w in (across, along)], 2) / WOOD_TILE
    return Soup(soup.corners, soup.normals, soup.material, soup.paint, uv)


def level_grain(corners, up):
    """The way the grain runs on level faces: along the side of the tower, the middle desk and its ledge, and round the stair on its caps."""
    along = lambda bearing: facing(FRAME, (0, 0, 0), bearing).ways[0]
    spots = corners.mean(1)
    way = np.array([along(side) for side in SIDES])[half_widths(FRAME, spots).argmax(1)]
    middle = in_the_middle(corners)
    way[middle] = along(MIDDLE_FACES)
    way[middle & (spots[:, 2] > DESK + LEDGE_OVER)] = along(MIDDLE_FACES + 90)
    radius, *rings = CAPS
    turned, cap = np.degrees(np.arctan2(spots[:, 1], spots[:, 0])), on_a_cap(corners, up)
    for (first, step), ring in zip(rings, (np.hypot(*spots[:, :2].T) < radius, np.hypot(*spots[:, :2].T) >= radius), strict=True):
        piece = np.radians(first + np.round((turned - first) / step) * step)
        way = np.where((cap & ring)[:, None], np.column_stack([-np.sin(piece), np.cos(piece), np.zeros(len(piece))]), way)
    return way


def on_the_lip(corners):
    """Which triangles are the front of the lip behind the desks."""
    low, high = LIP_Z
    far = half_widths(FRAME, corners.reshape(-1, 3)).max(1).reshape(-1, 3)
    return (corners[..., 2] > low).all(1) & (corners[..., 2] < high).all(1) & (far > LIP_FROM).all(1)


class BlueChair:
    """The cut as build_chairs reads it, with the seat and the back's cushion of the master in pale blue."""

    def __init__(self, cut):
        self.cut = cut

    def part(self, name, member, whole):
        corners, looks = self.cut.part(name, member, whole=whole)
        soft = (corners[..., 2].max(1) < SEAT_TOP) | (looks == plain(BLACK)) | (looks == plain(BLACK) + " back")
        return corners, np.where(whole & soft, plain(CUSHION), looks)


def build_all_chairs(cut):
    """The five chairs, all copies of one, and the collars at the feet of their posts."""
    places = [(x, y, CHAIR.faces - faces, 0.0) for x, y, faces in CHAIRS]
    blue = Chair(CHAIR.member, CHAIR.middle, CHAIR.faces, CUSHION, CHAIR.post, CHAIR.most)
    grey_ones = build_chairs(FRAME, cut, CHAIR, [p for i, p in enumerate(places) if i != BLUE])
    return join([grey_ones, build_chairs(FRAME, BlueChair(cut), blue, [places[BLUE]]), chair_collars(places, HOUSING)])


# ================================================================ pictures
def draw_images(photos):
    """Every image of the cab by its name. photos holds the pictures that cab_cut.py kept, by their number."""
    size = SCREEN_PICTURES
    screens = {
        "radar": draw_radar(draw_radar_map(size["radar"]), size["radar"], RADAR_TARGETS),
        "surface": draw_surface(size["surface"]),
        "info": draw_named_info(size["info"]),
        "clearance": draw_clearance(size["clearance"]),
        "flow": draw_flow(size["flow"]),
        "desk": draw_desk(size["desk"]),
        "weather": draw_weather(size["weather"]),
        "cameras": draw_cameras(size["cameras"]),
        "lights": draw_lights(size["lights"], RUNWAYS, RUNWAY_ROOM),
        "screens": draw_small_screens(photos[str(WIND_PHOTO)]),
    }
    tiles = draw_tiles(TILE_PAINTS, TILES)
    drawn = {name: made.pixels for name, made in screens.items()} | {name: tiles[name] for name in TILES} | {"wood": draw_wood(*WOOD_SIZE)}
    found = {name: photos[str(number)] / 255 for name, number in PHOTO_OF.items()}
    panels = {"landing": draw_landing_front, "radar keys": draw_radar_keys, "paper plan": draw_plan, "paper table": draw_table}
    found |= {name: draw(*PLACES[name][2:]).pixels for name, draw in panels.items()}
    return draw_all(drawn, {"pictures": draw_pictures(found, SHEETS).pixels})


def draw_small_screens(wind):
    """The sheet of the small screens, with the digits of the visual range and of both landing systems."""
    made = draw_screens(wind, SHEETS.screens, PLACES, "")
    draw_visual_range(made, PLACES["range"], *RANGE_LINES)
    for words in LANDING_NUMBERS:
        left, top, wide, high = PLACES[f"digits {words}"]
        made.box((left - 3, top - 3, left + wide + 3, top + high + 3), DIGIT_GROUND)
        tall, narrow = fitted((wide, high), DIGITS_HIGH[0], words, DIGITS_HIGH[1])
        made.middle((left, top, left + wide, top + high), tall, words, DIGIT_RED, narrow)
    return made


def draw_named_info(size):
    """The shared information screen, with the tower's name narrowed to its field."""
    made, room = draw_info(size, ""), [c * size for c in TOWER_NAME_ROOM]
    tall, narrow = fitted((room[2] - room[0], room[3] - room[1]), TOWER_NAME_HIGH, TOWER_NAME, 1.0)
    made.middle(room, tall, TOWER_NAME, AMBER, narrow)
    return made


def dashes(points):
    """The pieces of a line through points that a dashed line shows, each by its two ends."""
    (start, end), (drawn, left_out) = np.asarray(points, float), RADAR_DASH
    way, far = normalised(end - start), np.linalg.norm(end - start)
    return [np.array([start + a * way, start + min(a + drawn, far) * way]) for a in np.arange(0.0, far, drawn + left_out)]


def draw_radar_map(size):
    """How much of each pixel the lines of the radar map cover, 0 to 255."""
    made, high = Sheet(size, size, "#000000"), np.array([1.0, RADAR_ROUND])
    turns = np.linspace(0, 2 * np.pi, 181)
    circle = np.column_stack([np.cos(turns), np.sin(turns)]) * high
    middle, radii = RADAR_CIRCLES
    for radius in radii:
        made.line((np.array(middle) + radius * circle) * size, RADAR_LINE, RADAR_HALF)
    lines = []
    for *ends, strokes in RADAR_COURSES:
        start, end = np.array(ends)
        way = normalised((end - start) * high)
        across = 0.5 * RADAR_STROKE * np.array([way[1], -way[0]]) * high
        lines += dashes(ends) + [np.array([p - across, p + across]) for p in (start + part * (end - start) for part in strokes)]
    for spot in np.array(RADAR_CROSSES):
        lines += [np.array([spot - way * high, spot + way * high]) for way in 0.5 * RADAR_CROSS * np.eye(2)]
    for spot in np.array(RADAR_RINGS):
        lines += [spot + RADAR_RING * circle[::6]]
        lines += [np.array([spot + RADAR_RING * way, spot + (RADAR_RING + RADAR_TICK) * way]) for way in circle[:-1:45]]
    for spot in np.array(RADAR_SQUARES):
        lines.append(spot + RADAR_SQUARE * np.array([(-1, -1), (1, -1), (1, 1), (-1, 1), (-1, -1)]) * high)
    for line in lines:
        made.line(line * size, RADAR_LINE, RADAR_FULL)
    return made.pixels[..., 0] * 255


def from_the_tower(bearing, metres):
    """How far east and south of the tower something lies."""
    return np.array([metres * math.sin(math.radians(bearing)), -metres * math.cos(math.radians(bearing))])


def draw_surface(size):
    """The surface radar, north up: two runways with their taxiways, three blocks and five targets. No writing."""
    ground, runway, taxiway, block, target = SURFACE_PAINTS
    made, (wide, narrow, off) = Sheet(size, size, ground), SURFACE_LINES
    ends = np.array([[from_the_tower(*end) for end in row] for row in RUNWAYS])
    low, high = ends.min((0, 1)), ends.max((0, 1))
    scale = SURFACE_HIGH * size / (high[1] - low[1]) * np.array([1 / SURFACE_ROUND, 1.0])
    place = lambda spot: size / 2 + (spot - (low + high) / 2) * scale
    inward = [place(row) + (side * off, 0) for row, side in zip(ends, (1, -1), strict=True)]
    level = place(np.zeros(2))[1]
    for row in inward:
        made.line(row, narrow, taxiway)
    made.line([(row[:, 0].mean(), level) for row in inward], narrow, taxiway)
    for row in ends:
        spots = place(row)
        made.box((*(spots.min(0) - (wide / 2, 0)), *(spots.max(0) + (wide / 2, 0))), runway)
    for bearing, metres, *sides in SURFACE_BLOCKS:
        spot, half = place(from_the_tower(bearing, metres)), np.array(sides) / 2 * scale
        made.box((*(spot - half), *(spot + half)), block)
    for x, y in SURFACE_TARGETS:
        made.box((x - SURFACE_TARGET, y - SURFACE_TARGET, x + SURFACE_TARGET, y + SURFACE_TARGET), target)
    return made


def draw_weather(size):
    """The weather screen: the airport's name, rows of bars in a frame, an empty table, and a row of bars at the foot."""
    ground, frame, name, ink, last = WEATHER_PAINTS
    made, at = Sheet(size, size, ground), lambda corners: [c * size for c in corners]
    words, room, high = WEATHER_NAME
    made.middle(at(room), high, words, name)
    made.ring(at(WEATHER_FRAME), 3.0, frame)
    top, foot, rows = WEATHER_ROWS
    for left, right in WEATHER_COLUMNS:
        made.writing(at((left, top, right, foot)), rows, ink, 0.42)
    made.writing(at(WEATHER_LONG), 1, ink, 0.60)
    left, top, right, foot = at(WEATHER_TABLE)
    for part in np.linspace(0, 1, 4):
        x, y = left + part * (right - left), top + part * (foot - top)
        made.line([(x, top), (x, foot)], 1.5, frame)
        made.line([(left, y), (right, y)], 1.5, frame)
    for box in WEATHER_FOOT:
        made.box(at(box), last)
    return made


def taper(made, top, foot, colour):
    """A face that runs to a point far off: level rows between two edges. top and foot are each its left, its right and its height, in pixels."""
    first, last = round(top[2]), round(foot[2])
    for y in range(first, last):
        part = (y - first) / (last - first)
        made.box((top[0] + part * (foot[0] - top[0]), y, top[1] + part * (foot[1] - top[1]), y + 1), colour)


def draw_fence(made, at):
    """A fence before level ground."""
    dark, low, _, high, light = CAMERA_GREYS
    made.box((*at(0, 0), *at(1, 0.42)), light)
    made.box((*at(0, 0.42), *at(1, 1)), low)
    for x in np.arange(-0.6, 1.0, 0.045):
        made.line([at(x, 0.24), at(x + 0.6, 0.80)], 0.8, high)
        made.line([at(x + 0.6, 0.24), at(x, 0.80)], 0.8, high)
    for y in (0.24, 0.80):
        made.line([at(0, y), at(1, y)], 2.5, dark)
    for x in (0.10, 0.36, 0.62, 0.88):
        made.line([at(x, 0.20), at(x, 0.88)], 4.0, dark)


def draw_gate(made, at):
    """A path with a closed gate."""
    dark, low, middle, high, light = CAMERA_GREYS
    made.box((*at(0, 0), *at(1, 0.38)), light)
    made.box((*at(0, 0.38), *at(1, 1)), low)
    taper(made, (at(0.36, 0)[0], at(0.64, 0)[0], at(0, 0.44)[1]), (at(0.08, 0)[0], at(0.92, 0)[0], at(0, 1)[1]), high)
    for left, right in ((0.0, 0.31), (0.69, 1.0)):
        made.box((*at(left, 0.26), *at(right, 0.54)), middle)
    for y in (0.27, 0.40, 0.53):
        made.line([at(0.33, y), at(0.67, y)], 2.5, dark)
    for x in np.linspace(0.33, 0.67, 9):
        made.line([at(x, 0.27), at(x, 0.53)], 1.6, dark)
    for x in (0.32, 0.68):
        made.line([at(x, 0.21), at(x, 0.57)], 6.0, dark)


def draw_door(made, at):
    """A wall with a closed door."""
    dark, low, middle, high, light = CAMERA_GREYS
    made.box((*at(0, 0), *at(1, 0.80)), high)
    made.box((*at(0, 0.80), *at(1, 1)), low)
    for y in (0.20, 0.40, 0.60):
        made.line([at(0, y), at(1, y)], 1.0, middle)
    made.box((*at(0.36, 0.18), *at(0.66, 0.80)), light)
    made.box((*at(0.385, 0.21), *at(0.635, 0.80)), middle)
    made.box((*at(0.59, 0.50), *at(0.615, 0.53)), light)
    made.box((*at(0.30, 0.80), *at(0.72, 0.84)), dark)


def draw_corridor(made, at):
    """An empty corridor that runs away from the eye."""
    dark, low, middle, high, light = CAMERA_GREYS
    (left, top), (right, foot), (wide, deep) = at(0.40, 0.36), at(0.60, 0.60), at(1, 1)
    near, over = at(0, 0)
    made.box((near, over, (near + wide) / 2, deep), middle)
    made.box(((near + wide) / 2, over, wide, deep), low)
    taper(made, (near, wide, over), (left, right, top), high)
    taper(made, (left, right, foot), (near, wide, deep), dark)
    made.box((left, top, right, foot), light)
    made.box((*at(0.47, 0.44), *at(0.53, 0.60)), middle)
    lamp = lambda y: (at(0.38 + 0.267 * y, 0)[0], at(0.62 - 0.267 * y, 0)[0], at(0, y)[1])
    for one, two in ((0.05, 0.11), (0.17, 0.215), (0.26, 0.29)):  # lamps in the ceiling, the farther the smaller
        taper(made, lamp(one), lamp(two), light)


def draw_cameras(size):
    """Four empty scenes in grey, two by two. They show no real place, no person, no writing and no time."""
    made, side = Sheet(size, size, "#050606"), (size - CAMERA_SEAM) // 2
    for k, draw in enumerate((draw_fence, draw_gate, draw_door, draw_corridor)):
        field = Sheet(side, side, CAMERA_GREYS[0])
        draw(field, field.part(0, 0, side, side))
        made.paste((k % 2) * (side + CAMERA_SEAM), (k // 2) * (side + CAMERA_SEAM), field.pixels)
    return made


def draw_landing_front(wide, high):
    """The front of a landing system, with the dark window behind its digits where SCREEN_ON has them."""
    size, ((x, z), (x1, z1)) = FACES["landing"][0], SCREEN_ON[f"digits {LANDING_NUMBERS[0]}"]
    across, down = (units / LANDING_PHOTO for units in LANDING_SIZE)
    panel_ = LandingPanel(
        LANDING_SIZE,
        tuple((a * across, b * down, c * across, d * down) for a, b, c, d in LANDING_FRAMES),
        tuple((a * across, b * down, tall * down, words) for a, b, tall, words in LANDING_WORDS),
        tuple((a * across, b * down, kind) for a, b, kind in LANDING_LAMPS),
        digits=(
            *(((x - x1 / 2) / size[0] + 0.5) * 840, (0.5 - (z + z1 / 2) / size[1]) * 560),
            *(((x + x1 / 2) / size[0] + 0.5) * 840, (0.5 - (z - z1 / 2) / size[1]) * 560),
        ),
    )
    return draw_landing(wide, high, panel_, LANDING_PAINTS)


def draw_plan(wide, high):
    """A sheet with the two runways, north up, a frame and three grey bars. Nothing on it can be read."""
    made, inset = Sheet(wide, high, WHITE), PLAN_FRAME * wide
    made.ring((inset, inset, wide - inset, high - inset), 1.2, TABLE_INK)
    ends = np.array([[from_the_tower(*end) for end in runway] for runway in RUNWAYS])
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


# ================================================================ places and shapes of the devices
def on_slope(slope, middle, over):
    """The place of a thing that lies square to a slope of the consoles, over metres before it. middle is moved there square to the slope."""
    normal, off = np.array(SLOPES[slope][0]), SLOPES[slope][1]
    normal, off = normal / np.linalg.norm(normal), off / np.linalg.norm(normal)
    middle = np.array(middle) - (np.array(middle) @ normal - off - over) * normal
    bearing = AXIS - math.degrees(math.atan2(normal[1], normal[0]))
    return facing(FRAME, middle, bearing, math.degrees(math.asin(normal[2])))


def voice_places():
    return [facing(FRAME, middle, *looks) for middle, looks in VOICES]


def thing_places(table):
    """The places of a thing of the author's and of its copy."""
    return [facing(FRAME, point, *looks) for point, looks in table]


def fan_places():
    return [facing(FRAME, (x, y, CEILING[2]), AXIS - 90) for x, y in FANS]


def copied(soup, table):
    """A thing of the author's where it stands, and once more where its copy does."""
    one, two = thing_places(table)
    copy = Soup(two.world(one.own(soup.corners)), soup.normals @ one.ways.T @ two.ways, soup.material, soup.paint, soup.uv)
    return join([soup, copy])


def rectangle(box, y):
    """The corners of an upright rectangle, given by left, foot, right and head, so far forward."""
    x0, z0, x1, z1 = box
    return [(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)]


def sheet_of(made, box, before, look):
    """A flat rectangle that looks forward."""
    made.face(rectangle(box, before), look, (0, 1, 0))


def border(made, outer, inner, before, look):
    """A flat frame between two rectangles that looks forward."""
    one, two = rectangle(outer, before), rectangle(inner, before)
    for i in range(4):
        j = (i + 1) % 4
        made.face([one[i], one[j], two[j], two[i]], look, (0, 1, 0))


def disc(made, circle, before, look, sides):
    """A flat round spot on a face. circle holds its middle, right and up, and its radius."""
    spot, radius = circle
    turns = 2 * np.pi * (np.arange(sides) + 0.5) / sides
    made.face([(spot[0] + radius * math.cos(t), before, spot[1] + radius * math.sin(t)) for t in turns], look, (0, 1, 0))


def upright(made, axle, shape, look):
    """A round shape about an upright axle, given by how far right and forward it stands.

    shape holds heights with their radii, how many sides it has, and which of its two ends are closed.
    """
    profile, sides, ends = shape
    turns = 2 * np.pi * (np.arange(sides) + 0.5) / sides
    made.loft([[(axle[0] + r * math.cos(t), axle[1] + r * math.sin(t), z) for t in turns] for z, r in profile], look, ends)


def knob(made, spot, radius, turned):
    """A round knob on a plate with a white pointer, turned so many degrees from upright, clockwise."""
    x, z = spot
    round_knob(made, (x, z, radius, KNOB_HIGH, BLACK), 0.0)
    way = np.array([math.sin(math.radians(turned)), math.cos(math.radians(turned))])
    side = 0.0011 * np.array([way[1], -way[0]])
    ends = (0.1 * radius * way - side, 0.1 * radius * way + side, 0.7 * radius * way + side, 0.7 * radius * way - side)
    made.face([(x + a, KNOB_HIGH + 0.0005, z + b) for a, b in ends], plain(WHITE), (0, 1, 0))


def round_knob(made, row, before):
    """A round knob on a face that lies so far forward. row is one of the knobs of FACES."""
    x, z, radius, high, paint = row
    rings = ((-0.001, radius), (0.7 * high, 0.92 * radius), (high, 0.74 * radius))
    large = radius > KNOB_LARGE
    made.lathe((x, before, z), rings if large else rings[::2], KNOB_SIDES if large else KNOB_SIDES - 2, plain(paint))


def raised(made, box, heights, look, uv=None):
    """A box on the face of a plate, given by left, foot, right and head. heights is from where to where it reaches forward."""
    made.loft([rectangle(box, y) for y in heights], look, (False, True), uv)


def about_middle(wide, high):
    """Left, foot, right and head of a rectangle about the middle."""
    return -wide / 2, -high / 2, wide / 2, high / 2


def corners_cut(size, steps):
    """The outline of a plate with round corners, right and up of its middle. size is wide, high and the corners' radius."""
    wide, high, radius = size
    x, z, turns = wide / 2 - radius, high / 2 - radius, np.radians(np.linspace(0, 90, steps))
    quarters = ((x, z, 0), (-x, z, 90), (-x, -z, 180), (x, -z, 270))
    return [(a + radius * math.cos(t + math.radians(q)), b + radius * math.sin(t + math.radians(q))) for a, b, q in quarters for t in turns]


def screen_in(place, name, before):
    """The small screen name, before the face of the panel or housing that stands at a place."""
    (x, z), size = SCREEN_ON[name]
    out = place.ways[1]
    looks = AXIS - math.degrees(math.atan2(out[1], out[0])), math.degrees(math.asin(out[2]))
    return small_screen(FRAME, (name, place.world((x, before, z)), size, looks), (), SHEETS, WHITE)


# ================================================================ monitors
def housing(kind, paint):
    """The housing of a flat monitor, closed behind."""
    shape, steps = HOUSINGS[kind]
    outer, _, (back, _, _), _ = shape
    made = Parts(paint)
    framed(made, shape, SCREEN)
    if steps:
        made.loft([rectangle(outer, back), *(rectangle(box, y) for box, y in steps)], plain(paint), (False, True))
    return made


def build_radar_monitors():
    """The flat radars, each on an arm of a pole that stands on the desk."""
    screen, dark = housing("radar", CONSOLE), plain(RADAR_PANEL_PAINT)
    sheet_of(screen, RADAR_KEYS, 0.0021, dark)
    sheet_of(screen, RADAR_LABEL, 0.0021, plain(PALE))
    (x, z), radius, far = RADAR_KNOB
    screen.lathe((x, 0.0, z), ((0.001, radius), (far, 0.9 * radius)), 10, plain(CONSOLE))
    screen.box(*ARM_MOUNT, plain(HOUSING))
    screen, made = screen.soup(), []
    for name, pole in RADAR_POLES.items():
        middle, _, (bearing, _) = MONITORS[name]
        made += [screen.placed(monitor_place(FRAME, MONITORS, name)), radar_pole(pole, DESK - middle[2]).placed(facing(FRAME, middle, bearing))]
    return join(made)


def radar_pole(pole, foot):
    """A round foot, a pole of two widths, and the arm to the back of the screen. foot is the desk's height from the screen's middle."""
    made, look = Parts(), plain(HOUSING)
    upright(made, pole, ([(foot + z, r) for z, r in POLE_FOOT], 20, (False, True)), look)
    upright(made, pole, ([(foot + POLE_FOOT[-1][0] - 0.001, POLE_THIN), (POLE_THICK_Z[0] + 0.001, POLE_THIN)], 12, (False, False)), look)
    upright(made, pole, ([(z, POLE_THICK) for z in POLE_THICK_Z], 16, (True, True)), look)
    way = np.subtract(ARM_END, pole)
    side = ARM_WIDE / 2 * np.array([way[1], -way[0]]) / np.linalg.norm(way)
    plan = [pole + side, ARM_END + side, ARM_END - side, pole - side]
    made.loft([[(x, y, z) for x, y in plan] for z in ARM_Z], look)
    return made.soup()


def build_all_office_monitors():
    """The office monitors, each with its foot turned as the author's stands. Unturned, that on bearing 22 reaches far over the desk's edge."""
    made = []
    for name, turned in OFFICE_FEET.items():
        one, place = build_office_monitors(FRAME, {name: OFFICE[name]}, (), OFFICE_SHAPE, DEVICE_PAINTS), monitor_place(FRAME, MONITORS, name)
        own, t, neck = place.own(one.corners), math.radians(turned), np.array([*OFFICE_NECK, 0.0])
        turn = np.array([[math.cos(t), math.sin(t), 0], [-math.sin(t), math.cos(t), 0], [0, 0, 1]])
        foot = own[..., 2].max(1) < OFFICE_FOOT_HEAD
        one.corners[foot] = place.world((own[foot] - neck) @ turn + neck)
        one.normals[foot] = one.normals[foot] @ place.ways.T @ turn @ place.ways
        made.append(one)
    return join(made)


def build_flat(name, kind, paint):
    """A flat monitor in its housing, with a foot where it stands on nothing else."""
    place = monitor_place(FRAME, MONITORS, name)
    made = [housing(kind, paint).soup().placed(place)]
    if name in FLAT_FEET:
        made.append(foot_of(FRAME, place, FLAT_FEET[name], DESK, CONSOLE))
    return join(made)


def build_info_screens():
    """The information screens, each with five plain keys under it."""
    made, (side, front) = housing("info", HOUSING), INFO_KEY
    for x, z in INFO_KEYS:
        box = (x - side / 2, z - side / 2, x + side / 2, z + side / 2)
        made.loft([rectangle(box, y) for y in (0.002, front)], plain("#8F9498"), (False, True))
    one = made.soup()
    return join([one.placed(monitor_place(FRAME, MONITORS, name)) for name in MONITORS if name.endswith("_info")])


def build_camera_monitors():
    """Three flat frames. The widest has a curved back and stands on a neck and a foot of its own."""
    wide, look = housing("wide camera", CONSOLE), plain(CONSOLE)
    (_, low, _, high), *_ = HOUSINGS["wide camera"][0]
    wide.prism(WIDE_BACK, lambda p, z: (p[0], p[1], z), (low, high), look)
    wide.prism(WIDE_NECK, lambda p, x: (x, p[0], p[1]), (-WIDE_NECK_HALF, WIDE_NECK_HALF), plain(HOUSING))
    wide.box(*WIDE_FOOT, plain(HOUSING))
    small, large = (build_flat(name, kind, HOUSING) for name, kind in (("monitor_080_cameras", "small camera"), ("monitor_104_cameras", "camera")))
    return join([small, wide.soup().placed(monitor_place(FRAME, MONITORS, "monitor_094_cameras")), large])


def build_clearance_screen(cut):
    """The author's clearance screen, closed behind, on a plate."""
    place, back = monitor_place(FRAME, MONITORS, "monitor_008_clearance"), Parts()
    outline_, y = CLEARANCE_BACK
    back.face([(x, y, z) for x, z in outline_], plain(HOUSING), (0, -1, 0))
    sheet_of(back, *CLEARANCE_GROUND, plain(SCREEN))
    (middle, _, (bearing, _)), (half, head) = MONITORS["monitor_008_clearance"], CLEARANCE_PLATE
    plate = block_under(FRAME, (middle[:2], half, (DESK, head)), bearing, CONSOLE)
    return join([finish(*cut.part("clearance screen")), back.soup().placed(place), plate])


# ================================================================ devices on the slopes
def voice_panel():
    """One voice panel, closed behind: its housing, a black rim, a pale plate with a fine line, and the dark ground of its screen."""
    made, (back, rim, front), less = Parts(BLACK), VOICE_DEPTHS, VOICE_LESS
    x0, z0, x1, z1 = VOICE_OUTER
    made.box((x0 + less, back, z0 + less), (x1 - less, rim, z1 - less), plain(HOUSING))
    made.face(rectangle(VOICE_OUTER, rim), plain(BLACK), (0, -1, 0))
    framed(made, (VOICE_OUTER, VOICE_HOLE, (rim, front, 0.0), 0.001), SCREEN)
    border(made, VOICE_PLATE, VOICE_HOLE, front + 0.0006, plain(PALE))
    left, foot, right, head = VOICE_LINE
    for box in (
        (left, foot, left + VOICE_LINE_WIDE, head),
        (right - VOICE_LINE_WIDE, foot, right, head),
        (left, foot, right, foot + VOICE_LINE_WIDE),
    ):
        sheet_of(made, box, front + 0.0012, plain(WHITE))
    for spot in VOICE_SCREWS:
        disc(made, (spot, 0.0048), front + 0.0006, plain(PALE), 8)
    return made.soup()


def build_voice_panels():
    one, places = voice_panel(), voice_places()
    screens = [small_screen(FRAME, ("voice", middle, VOICE_SCREEN, looks), (), SHEETS, WHITE) for middle, looks in VOICES]
    return join([*(one.placed(place) for place in places), *screens])


def plate_at(made, middle):
    """A pale plate with a thin black edge."""
    (x, z), (wide, high), rim = middle, PLATE, PLATE_RIM
    made.loft([rectangle((x - wide / 2, z - high / 2, x + wide / 2, z + high / 2), y) for y in (PLATE_FOOT, 0.0)], plain(BLACK), (False, True))
    sheet_of(made, (x - wide / 2 + rim, z - high / 2 + rim, x + wide / 2 - rim, z + high / 2 - rim), 0.0006, plain(PALE))


def speaker_set(plates, one_frame):
    """A speaker with its knob plates, one row of SPEAKERS."""
    made = Parts()
    if one_frame:
        made.loft([rectangle(SPEAKER_FRAME, y) for y in (PLATE_FOOT, -SPEAKER_FRAME_BACK)], plain(HOUSING), (False, True))
        for spot in SPEAKER_SCREWS:
            disc(made, (spot, 0.0032), -SPEAKER_FRAME_BACK + 0.0006, plain(WHITE), 6)
    plate_at(made, SPEAKER_PLATE)
    disc(made, ((0.0, 0.0), GRILLE_R), 0.0012, plain(DARK), GRILLE_SIDES)
    for x, z in SPEAKER_JACKS:
        sheet_of(made, (x - 0.0020, z - 0.0020, x + 0.0020, z + 0.0020), 0.0012, plain(DARK))
    for x, z, knobs in plates:
        plate_at(made, (x, z))
        for right, up, radius, turned in PLATE_KNOBS[knobs]:
            knob(made, (x + right, z + up), radius, turned)
    return made.soup()


def build_speakers():
    return join([speaker_set(plates, one_frame).placed(on_slope(slope, middle, OVER)) for slope, middle, plates, one_frame in SPEAKERS])


def build_alarm():
    made = Parts()
    made.box(*ALARM_BODY, plain(RED))
    for low, high, paint in ALARM_PARTS:
        made.box(low, high, plain(paint))
    disc(made, ALARM_DISC, ALARM_BODY[1][1] + 0.0008, plain(WHITE), 8)
    return made.soup().placed(on_slope(*ALARM, 0.0))


# ================================================================ panels on the slopes and in the consoles' front edges
def picture_panel(picture, foot):
    """A plate that carries a picture, with its raised keys and its knobs. foot is how far forward its back lies."""
    size, keys, knobs = FACES[picture]
    size = tuple(side + 2 * HOLE_PAST for side in size)
    made, _, _ = panel(Front(picture, size, (size,), (), None), foot, SHEETS, BLACK)
    for *box, high in keys:
        raised(made, box, (-0.001, high), IN_PICTURES, picture_over(SHEETS, picture, size))
    for row in knobs:
        round_knob(made, row, 0.0)
    return made


def build_panels(group):
    """The panels of one group of PANELS, each with the small screen on it."""
    made = []
    for picture, slope, middle, screen in PANELS[group]:
        place = on_slope(slope, middle, OVER)
        made.append(picture_panel(picture, PLATE_FOOT).soup().placed(place))
        if screen:
            made.append(screen_in(place, screen, 0.0))
    return join(made)


def build_radar_knobs():
    """The radar's knob panel: twelve knobs with a smaller one on each, and a slider, in a black frame."""
    ((picture, slope, middle, _),) = PANELS["radar knob panel"]
    made, ((across, up), wide, narrow) = picture_panel(picture, RADAR_FOOT), DOUBLE_KNOBS
    for x, z in ((x, z) for z in up for x in across):
        for (radius, high, sides), foot in ((wide, -0.001), (narrow, wide[1] - 0.001)):
            made.lathe((x, 0.0, z), ((foot, radius), (high, 0.92 * radius)), sides, plain(BLACK if foot < 0 else DARK))
    slider, high = RADAR_SLIDER
    raised(made, slider, (-0.001, high), plain(CONSOLE))
    raised(made, *RADAR_FRAME, plain(BLACK))
    return made.soup().placed(on_slope(slope, middle, RADAR_OVER))


def build_winds():
    """The wind displays: a dark housing, two knobs, a red lamp and the screen."""
    made, front = Parts(DARK), WIND[2][1]
    framed(made, WIND, SCREEN)
    for row in WIND_KNOBS:
        round_knob(made, row, front)
    disc(made, WIND_LAMP, front + 0.0006, plain(RED), 8)
    one, places = made.soup(), [on_slope(*row, OVER_WIND) for row in WINDS]
    return join([*(one.placed(place) for place in places), *(screen_in(place, "wind", 0.0) for place in places)])


def build_clocks():
    """The clocks: a cream plate, the clock's own front with a dark window, three knobs and a red lamp."""
    made, (box, front) = Parts(), CLOCK_FRONT
    raised(made, about_middle(*CLOCK), (PLATE_FOOT, 0.0), plain(CREAM))
    raised(made, box, (-0.001, front), plain(WHITE))
    sheet_of(made, CLOCK_WINDOW, front + 0.0006, plain(SCREEN))
    for row in CLOCK_KNOBS:
        round_knob(made, row, front)
    disc(made, CLOCK_LAMP, front + 0.0006, plain(RED), 6)
    one, places = made.soup(), [on_slope(*row, OVER) for row in CLOCKS]
    return join([*(one.placed(place) for place in places), *(screen_in(place, "clock", front + 0.0006) for place in places)])


def jack(made, spot, radii, before):
    """A jack in a face: a pale rim round a dark hole."""
    for radius, over, paint in zip(radii, (0.0006, 0.0012), (CORD_PAINT, SCREEN), strict=True):
        disc(made, (spot, radius), before + over, plain(paint), 8)


def build_jack_strips():
    """The black strips with four jacks, a pale piece at each end and no letters."""
    made, (inner, outer), half = Parts(), JACK_ENDS, JACK[1] / 2
    raised(made, about_middle(*JACK), (PLATE_FOOT, 0.0), plain(BLACK))
    for box in ((-outer, -half, -inner, half), (inner, -half, outer, half)):
        raised(made, box, (-0.001, JACK_END), plain(HOUSING))
    for left, foot, right, head in JACK_FIELDS:
        line = JACK_LINE
        border(made, (left, foot, right, head), (left + line, foot + line, right - line, head - line), 0.0006, plain(WHITE))
    for spot in JACK_HOLES:
        jack(made, spot, JACK_RINGS, 0.0)
    for spot in JACK_SCREWS:
        disc(made, (spot, 0.0020), JACK_END + 0.0006, plain(DARK), 6)
    one = made.soup()
    return join([one.placed(on_slope(*row, OVER)) for row in JACKS])


def build_pink_labels():
    """The pink labels, each with two jacks in a grey field and a switch that stands out."""
    made, half = Parts(), PINK_LABEL[1] / 2
    raised(made, about_middle(*PINK_LABEL), (PLATE_FOOT, 0.0), plain(PINK))
    for left, right in PINK_ENDS:
        raised(made, (left, -half, right, half), (-0.001, PINK_END), plain(PINK))
    made.face([(x, 0.0006, z) for x, z in PINK_OVAL], plain(HOUSING), (0, 1, 0))
    for spot in PINK_JACKS:
        jack(made, spot, PINK_RINGS, 0.0006)
    (x, z), body, lever = PINK_SWITCH
    for (radius, high, sides), foot in ((body, -0.001), (lever, body[1] - 0.001)):
        made.lathe((x, 0.0, z), ((foot, radius), (high, radius)), sides, plain(HOUSING))
    one = made.soup()
    return join([one.placed(on_slope(*row, OVER)) for row in PINKS])


def plain_plate(size, paint, boxes, knobs):
    """One row of PLATES without its place."""
    made = Parts()
    raised(made, about_middle(*(side + 2 * HOLE_PAST for side in size)), (PLATE_FOOT, 0.0), plain(paint))
    for *box, high, look in boxes:
        if high < FLAT_BOX:
            sheet_of(made, box, high, plain(look))
        else:
            raised(made, box, (-0.001, high), plain(look))
    for row in knobs:
        round_knob(made, row, 0.0)
    return made.soup()


def build_plates():
    """The plain plates, the fire panel, the silver box with its buttons and the dark board with a sheet of paper."""
    made = [plain_plate(*more).placed(on_slope(slope, middle, OVER)) for slope, middle, *more in PLATES.values()]
    fire, silver, board, rim = Parts(CREAM), Parts(), Parts(), corners_cut(BOARD_SIZE, 5)
    framed(fire, FIRE_SHAPE, WHITE)
    round_knob(fire, FIRE_KNOB, 0.0)
    raised(silver, SILVER_BOX, (-0.001, SILVER_HIGH), f"cab_metal {METAL}")
    for row in SILVER_KNOBS:
        round_knob(silver, row, SILVER_HIGH)
    board.loft([[(x, y, z) for x, z in rim] for y in (PLATE_FOOT, 0.0)], plain(DARK), (False, True))
    sheet_of_board = upright_face(BOARD_PAPER, 0.001, IN_PICTURES, picture_over(SHEETS, "paper table", BOARD_PAPER))
    made += [fire.soup().placed(on_slope(*FIRE, FIRE_OVER)), silver.soup().placed(on_slope(*SILVER, 0.0))]
    return join([*made, *(part.placed(on_slope(*BOARD_PLATE, OVER)) for part in (board.soup(), sheet_of_board))])


def build_trays():
    """The grey trays, whose ribs overlap like shingles, on dark sides."""
    made, half, (low, high) = Parts(), TRAY_WIDE / 2, TRAY_RIB
    first, last = TRAY_EDGES[0], TRAY_EDGES[-1]
    for z0, z1 in pairwise(TRAY_EDGES):
        made.face([(-half, low, z0), (half, low, z0), (half, high, z1), (-half, high, z1)], plain(CONSOLE), (0, 1, 0))
        foot = -0.001 if z0 == first else high
        made.face([(-half, foot, z0), (half, foot, z0), (half, low, z0), (-half, low, z0)], plain(BLACK), (0, 0, -1))
        for x in (-half, half):
            made.face([(x, -0.001, z0), (x, -0.001, z1), (x, high, z1), (x, low, z0)], plain(BLACK), (x, 0, 0))
    made.face([(-half, -0.001, last), (half, -0.001, last), (half, high, last), (-half, high, last)], plain(BLACK), (0, 0, 1))
    one = made.soup()
    return join([one.placed(on_slope(*row, 0.0)) for row in TRAYS])


# ================================================================ plain machines and papers
def build_papers():
    """Sheets on the desk, whose upper edge lies away from the reader."""
    made = []
    for k, (picture, (x, y), size, bearing) in enumerate(PAPERS):
        place = facing(FRAME, (x, y, DESK + PAPER_OVER), bearing, 90.0)
        made += [sheet.placed(place) for sheet in paper(picture, size, -k * PAPER_STEP)]
    return join(made)


def paper(picture, size, before):
    """A sheet with its picture: turned where it is higher than wide, twice side by side where it is very wide, so that nothing is drawn out much."""
    wide, high = size
    if wide / high > PAPER_WIDE:
        half = upright_face((wide / 2, high), before, IN_PICTURES, picture_over(SHEETS, picture, (wide / 2, high)))
        return [half.placed(Place((side * wide / 4, 0.0, 0.0), np.eye(3) * (-1, 1, 1))) for side in (-1, 1)]
    over = picture_over(SHEETS, picture, (max(size), min(size)))
    return [upright_face(size, before, IN_PICTURES, over if wide > high else lambda p: over((p[2], p[1], -p[0])))]


def build_clipboard():
    """A board with round corners on the desk, and its clip: a bar that presses on the paper and a lever that stands off."""
    made, face, metal, d = Parts(), Parts(), f"cab_metal {METAL}", CLIP_SHEET
    rim, look, place = corners_cut(CLIP_BOARD, 5), plain("#A98A66"), facing(FRAME, CLIPBOARD[0], *CLIPBOARD[1])
    made.loft([[(x, y, z) for x, z in rim] for y in (0.0, CLIP_THICK)], look, (False, False))
    face.face([(x, CLIP_THICK, z) for x, z in rim], look, (0, 1, 0))
    top = Place(place.world((0.0, CLIP_THICK, 0.0)), place.ways)
    front = gridded(place.world(np.array(face.corners))[:, [0, 2, 1]], top, CLIPBOARD_GRID, look)
    made.box(*CLIP_BAR, metal)
    made.loft([[(x, y, z) for x, y in ((-half, y), (half, y), (half, y + d), (-half, y + d))] for y, z, half in CLIP_LEVER], metal)
    return join([made.soup().placed(place), front])


def build_cooktop():
    """The cooktop: a pale rim round a sunk field, on which two dark spirals lie."""
    made, (rim, field) = Parts(), COOKTOP_HIGH
    outer, inner = corners_cut(COOKTOP_RIM, 4), corners_cut(COOKTOP_FIELD, 4)
    made.loft([[(x, y, z) for x, z in outer] for y in (0.0, rim)], plain(PALE), (False, False))
    for i in range(len(outer)):
        (a, b), (c, d) = (outer[i - 1], outer[i]), (inner[i - 1], inner[i])
        made.face([(x, rim, z) for x, z in (a, b, d, c)], plain(PALE), (0, 1, 0))
        made.face([(*c[:1], rim, c[1]), (*d[:1], rim, d[1]), (*d[:1], field, d[1]), (*c[:1], field, c[1])], plain(PALE), (-c[0], 0, -c[1]))
    made.face([(x, field, z) for x, z in inner], plain(COOKTOP_PAINT), (0, 1, 0))
    for burner in BURNERS:
        spiral(made, burner, field)
    return made.soup().placed(facing(FRAME, COOKTOP[0], *COOKTOP[1]))


def spiral(made, burner, field):
    """The heating coil of a burner: a ridge that winds inward to a flat hub."""
    x, z, radius, half = burner
    disc(made, ((x, z), BURNER_HUB * radius), field + 0.0015, plain(BLACK), 10)
    count = BURNER_TURNS * BURNER_SIDES
    lines = []
    for k in range(count + 1):
        far, t = radius * (1 - (1 - BURNER_HUB) * k / count) - half * k / count, 2 * math.pi * k / BURNER_SIDES
        edges = ((far + half, 0.0002), (far, BURNER_HIGH), (far - half, 0.0002))
        lines.append([(x + r * math.cos(t), field + y, z + r * math.sin(t)) for r, y in edges])
    for one, two in pairwise(lines):
        for i in (0, 1):
            made.face([one[i], two[i], two[i + 1], one[i + 1]], plain(BLACK), (0, 1, 0))
    made.face(lines[0], plain(BLACK), np.subtract(lines[0][1], lines[1][1]))


def build_toaster():
    """The toaster oven: a box with a bent front, a dark window, a handle, three knobs and four feet. Blank, as all of these."""
    made, (left, right), head = Parts(), TOASTER_WIDE, TOASTER_FRONT[-1][1]
    before = lambda z: float(np.interp(z, [p[1] for p in TOASTER_FRONT], [p[0] for p in TOASTER_FRONT]))
    side = [*TOASTER_FRONT, (TOASTER_BACK, head), (TOASTER_BACK, TOASTER_FRONT[0][1])]
    made.prism(side, lambda p, x: (x, p[0], p[1]), (left, right), plain(PALE))
    (x0, x1), heights = TOASTER_WINDOW
    for z0, z1 in pairwise(heights):
        corners = ((x0, z0), (x1, z0), (x1, z1), (x0, z1))
        made.face([(x, before(z) + 0.001, z) for x, z in corners], plain(SCREEN), (0, 1, 0))
    (x0, x1), (foot, top), (near, far) = TOASTER_HANDLE
    y = before(top)
    made.box((x0, y + near, foot), (x1, y + far, top), plain(HOUSING), ends=(True, True))
    for x in (x0, x1 - 0.010):
        made.box((x, y - 0.002, foot + 0.001), (x + 0.010, y + near + 0.001, top - 0.001), plain(HOUSING))
    x, spots, (radius, high) = TOASTER_KNOBS
    for z in spots:
        round_knob(made, (x, z, radius, high, BLACK), before(z))
    half = TOASTER_FOOT
    for x, y in TOASTER_FEET:
        made.box((x - half, y - half, 0.0), (x + half, y + half, TOASTER_FRONT[0][1] + 0.001), plain(BLACK), ends=(False, False))
    return made.soup().placed(facing(FRAME, *TOASTER))


# ================================================================ devices on the desks
def key_rows():
    """Top and foot of each row of the radar keys in their picture, in pixels."""
    top, foot = KEY_ROWS[0][0], KEY_ROWS[-1][1]
    return tuple(((far - top) / (foot - top) * KEY_SHEET[1], (near - top) / (foot - top) * KEY_SHEET[1]) for far, near in KEY_ROWS)


def build_all_radar_keyboards():
    """The shared keyboard without its tray, which this one does not have: the keys and the ball stand on plates of their own."""
    picture, made = KeyPicture(left=0.0, wide=KEY_SHEET[0] / 10, size=KEY_SHEET, rows=key_rows()), []
    for row in RADAR_KEYBOARD_PLACES:
        one, place = build_radar_keyboards(FRAME, RadarKeyboards((row,), picture, ball_right=True), SHEETS, DEVICE_PAINTS), facing(FRAME, *row)
        one = one.only(one.paint != METAL)
        ball = place.own(one.corners)[..., 0].min(1) > KEY_PLATE_WIDE[1] + 0.001
        one.corners[ball] += BALL_ASIDE * place.ways[0]
        made.append(one)
    return join(made)


def build_telephones(cut):
    """The author's telephone, once more on the middle desk, where a block holds its back."""
    both = copied(finish(*cut.part("telephones"), CUT_TO["telephones"]), TELEPHONES)
    return join([both, foot_of(FRAME, thing_places(TELEPHONES)[1], TELEPHONE_FOOT, DESK, WOOD)])


def handset_cord():
    """The curled cord of a pink handset, in the handset's own axes: a tube whose rings are wide and narrow in turn."""
    line = np.array(CORD)
    far = np.concatenate([[0.0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
    stops = np.linspace(0, far[-1], round(far[-1] / CORD_STEP) + 1)
    spots = np.column_stack([np.interp(stops, far, line[:, k]) for k in range(3)])
    ways = normalised(np.gradient(spots, axis=0))
    sides = normalised(np.cross(ways, (0.0, 1.0, 0.0)))
    turns, (first, last) = 2 * np.pi * np.arange(CORD_SIDES) / CORD_SIDES, CORD_CURLED
    rings = []
    for k, (spot, way, side) in enumerate(zip(spots, ways, sides, strict=True)):
        radius = CORD_THICK[k % 2] if first < stops[k] < last else CORD_THIN
        rings.append([spot + radius * (math.cos(t) * side + math.sin(t) * np.cross(side, way)) for t in turns])
    made = Parts()
    made.loft(rings, plain(CORD_PAINT), (False, False))
    return made.soup()


def build_handsets(cut):
    """The author's pink handset with a new cord, which his cut to its budget would shred, and its copy."""
    cord = handset_cord().placed(thing_places(HANDSETS)[0])
    return copied(join([finish(*cut.part("handsets"), CUT_TO["handsets"] - len(cord)), cord]), HANDSETS)


def build_radios():
    made = [build_radio(FRAME, (foot, looks), stands - HANDLE_SHORT, DEVICE_PAINTS) for foot, looks, stands in RADIOS]
    return join([*made, block_under(FRAME, RADIO_BLOCK, RADIOS[0][1][0], CONSOLE)])


def build_strip_printer(cut):
    """The strip printer, and the author's holder behind it."""
    return join([finish(*cut.part("strip printer")), build_printer(FRAME, PRINTER, DESK, SHEETS, DEVICE_PAINTS)])


def build_extinguisher(cut):
    """The author's extinguisher on a bracket on the console's front."""
    made = Parts()
    for low, high in BRACKET_PARTS:
        made.box(low, high, plain(CONSOLE))
    bracket = made.soup().placed(facing(FRAME, *BRACKET))
    return join([finish(*cut.part("extinguisher"), CUT_TO["extinguisher"] - len(bracket)), bracket])


def build_fans():
    """One fan that stands still, its bowl unlit, placed under the ceiling twice."""
    made = Parts()
    upright(made, (0.0, 0.0), (FINIAL, FAN_SIDES, (True, False)), plain(FAN_METAL))
    upright(made, (0.0, 0.0), (FAN_BOWL, FAN_SIDES, (True, False)), plain(BOWL))
    upright(made, (0.0, 0.0), (FAN_BODY, FAN_SIDES, (True, False)), plain(FAN_METAL))
    far, radius, heights = IRON
    for turn in np.radians(BLADE_FIRST + 360 / BLADES * np.arange(BLADES)):
        out, across = np.array([math.cos(turn), math.sin(turn)]), np.array([-math.sin(turn), math.cos(turn)])
        spot = lambda p, z, out=out, across=across: (*(p[0] * out + p[1] * across), z + BLADE_LEAN * p[1])
        made.prism(BLADE_OUTLINE, spot, BLADE_Z, plain(BLADE))
        upright(made, far * out, ([(z, radius) for z in heights], 10, (True, False)), plain(FAN_METAL))
    one = made.soup()
    return join([one.placed(place) for place in fan_places()])


# ================================================================ board and sill
def build_board(left_out):
    """The wall between the desks and the sill, from the stair's floor up. left_out is the bearing of a side to leave out, or None."""
    rings, made = np.array([outline(FRAME, (a, a, z)) for a, z in BOARD]), []
    for k, side in enumerate(SIDES):
        if side == left_out:
            continue
        start, end = rings[:, k - 1], rings[:, k]  # a corner lies between its side and the next
        count = max(1, round(np.linalg.norm(end[0] - start[0]) / SILL_PIECE))
        for one, two in pairwise(start + (end - start) * i / count for i in range(count + 1)):
            for low in range(len(BOARD) - 1):
                made.append(flat([one[low], two[low], two[low + 1], one[low + 1]], "cab_plain", BOARD_PAINT, ray(FRAME, side + 180, 45)))
    return join(made)


def build_sill(leave_out_side):
    """The board, and the sill on it, in which our posts stand."""
    left_out = SIDES[-1] if leave_out_side else None
    return join([build_board(left_out), sill_ring(FRAME, SILL, BEVEL, SILL_PAINT, left_out)])


# ================================================================ the whole
def build_devices(cut):
    """Every group of devices that is built anew or mended, by its name."""
    return {
        "radar monitors": build_radar_monitors(),
        "surface monitor": build_flat("monitor_043_surface", "surface", HOUSING),
        "weather screen": build_flat("monitor_020_weather", "weather", HOUSING),
        "information screens": build_info_screens(),
        "clearance screen": build_clearance_screen(cut),
        "lights screen": build_flat("monitor_250_lights", "lights", BLACK),
        "office monitors": build_all_office_monitors(),
        "camera monitors": build_camera_monitors(),
        "voice panels": build_voice_panels(),
        "speakers and knobs": build_speakers(),
        "alarm": build_alarm(),
        "radar keyboards": build_all_radar_keyboards(),
        "large keyboards": join([build_flight_keyboard(FRAME, row, WHITE) for row in LARGE_KEYBOARDS]),
        "keyboards and mice": build_keyboards_and_mice(FRAME, cut, COMPUTER_KEYS, SHEETS, CUT_TO["keyboards and mice"]),
        "telephones": build_telephones(cut),
        "handsets": build_handsets(cut),
        "orange radios": build_radios(),
        "strip printer": build_strip_printer(cut),
        "extinguisher": build_extinguisher(cut),
        "fans": build_fans(),
        "radar knob panel": build_radar_knobs(),
        "wind displays": build_winds(),
        "clocks": build_clocks(),
        "jack strips": build_jack_strips(),
        "pink labels": build_pink_labels(),
        "plates": build_plates(),
        "trays": build_trays(),
        "papers": build_papers(),
        "clipboard": build_clipboard(),
        "cooktop": build_cooktop(),
        "toaster oven": build_toaster(),
    } | {group: build_panels(group) for group in PANELS if group != "radar knob panel"}


def build(cut, leave_out_side):
    """Every group of the cab as finished triangles, by its name, and the picture of each monitor by its own."""
    made = build_devices(cut) | {"room": build_room(cut), "chairs": build_all_chairs(cut), "sill": build_sill(leave_out_side)}
    made["ceiling"] = join(ceiling_and_strip(FRAME, CEILING, STRIP_FOOT, CEILING_PAINT))
    for name in cut.names:
        if name not in made:
            made[name] = finish(*cut.part(name), CUT_TO.get(name))
    made["pegs"] = join(pegs(join([soup for name, soup in made.items() if name not in ("chairs", "fans", "ceiling", "sill")])))
    monitors = {name: build_monitor(FRAME, MONITORS, name, WHITE) for name in MONITORS}
    return {name: grained(laid(without_needles(once(soup)), TILES)) for name, soup in made.items()}, monitors


def shade(groups, others):
    """The corner shading of all groups in their order. The wood is shaded as if the groups in FLAT were not there.

    A corner of the wood that a panel covers is dark, and would draw a wedge from under its edge. others are the corners of the monitors.
    """
    cab, flat_ones = join(groups.values()), np.concatenate([np.full(len(soup), name in FLAT) for name, soup in groups.items()])
    shading, wood = corner_shading(cab, others, tuple(MONITORS)), cab.material == "wood"
    about = np.concatenate([cab.corners[~wood & ~flat_ones], others])
    shading[wood] = corner_shading(cab.only(wood), about, tuple(MONITORS))
    return shading


def without_needles(soup):
    """The triangles but for those narrower than NEEDLE or, for their length, than NEEDLE_TIP."""
    long = np.linalg.norm(np.roll(soup.corners, -1, 1) - soup.corners, axis=2).max(1)
    return soup.only(2 * area(soup.corners) / long > np.maximum(NEEDLE, NEEDLE_TIP * long))


# ================================================================ gates
def things():
    """What gate 13 counts: the place of each thing and, in its own axes, two corners of the box that some part of it fills."""
    ring, wide = np.array(FOOT_RING_BOX[:3]) / 2, max(r for _, r in FAN_BODY)
    office = (-OFFICE_OUTER[0], HUMP_BACK, -OFFICE_OUTER[1]), (OFFICE_OUTER[0], OFFICE_DEPTHS[1], OFFICE_OUTER[1])
    voice = (VOICE_OUTER[0], VOICE_DEPTHS[0], VOICE_OUTER[1]), (VOICE_OUTER[2], VOICE_DEPTHS[2], VOICE_OUTER[3])
    keys = (KEY_PLATE_WIDE[0], KEY_PLATE[-1][0], 0.0), (BALL_ASIDE - BALL_PLATE_WIDE[0], KEY_PLATE[0][0], BALL[2] + BALL_HIGH)
    ends, heights = zip(*FLIGHT_BODY, strict=True)
    large = (-FLIGHT_WIDE, min(ends), 0.0), (FLIGHT_WIDE, max(ends), max(heights))
    strip = (-JACK[0] / 2, PLATE_FOOT, -JACK[1] / 2), (JACK[0] / 2, JACK_END, JACK[1] / 2)
    return {
        "chairs": [(Place((x, y, FOOT_RING_BOX[3]), np.eye(3)), (-ring, ring)) for x, y, _ in CHAIRS],
        "fans": [(place, ((-wide, -wide, FINIAL[0][0]), (wide, wide, FAN_BODY[-1][0]))) for place in fan_places()],
        "radar keyboards": [(facing(FRAME, *row), keys) for row in RADAR_KEYBOARD_PLACES],
        "large keyboards": [(facing(FRAME, *row), large) for row in LARGE_KEYBOARDS],
        "office monitors": [(monitor_place(FRAME, MONITORS, name), office) for name in OFFICE],
        "voice panels": [(place, voice) for place in voice_places()],
        "orange radios": [(facing(FRAME, foot, *looks), (RADIO_SIZE[0], (RADIO_SIZE[1][0], *RADIO_LIP[1][1:]))) for foot, looks, _ in RADIOS],
        "telephones": [(place, TELEPHONE_BOX) for place in thing_places(TELEPHONES)],
        "handsets": [(place, HANDSET_BOX) for place in thing_places(HANDSETS)],
        "jack strips": [(on_slope(*row, OVER), strip) for row in JACKS],
    }


def fronts():
    """What gate 5 looks at: the carpet, the ceiling, and the fronts under the desk on bearing 316."""
    return (
        ("straight down at 0, 0", (0, 0, EYE), (0, 0, -1), "carpet", lambda p: p[2], 0.0, 0.005),
        ("straight up at 0, 0", (0, 0, EYE), (0, 0, 1), "ceiling", lambda p: p[2], CEILING[2], 0.005),
        ("outward on bearing 316", (0, 0, 0.4), ray(FRAME, 316, 0), "wood", lambda p: math.hypot(p[0], p[1]), FRONT_316, 0.02),
    )


def gate_wall(report, model):
    """Every corner inside our wall under the glass: where it stands back, and where the band leans out over that."""
    p = model.corners.reshape(-1, 3)
    p = p[p[:, 2] <= GLASS.foot[0]]
    a, (step, back), (wide, lean) = half_widths(FRAME, p).max(1), WALL_BACK, BAND
    room = np.where(p[:, 2] < step - 1e-4, back, wide + lean * (p[:, 2] - step)) - a
    report.at_least("9 nearest to the limit under our glass", room.min(), -1e-4)
    if room.min() < 0:
        report.note("9 where under our glass", np.round(p[np.argsort(room)[:12]], 3).tolist())


def gate_bars(report, tower):
    """Our tower's window bars stay out of the room: what of its steel lies between two heights, edges that only cross them too."""
    model = glb.Glb(tower)
    corners = model.corners[model.material == model.material_named("steel_brown")] - [0, 0, CARPET_HEIGHT]
    t = math.radians(AXIS - TOWER_AXIS)
    corners = corners @ np.array([[math.cos(t), math.sin(t), 0], [-math.sin(t), math.cos(t), 0], [0, 0, 1]])
    one, two = corners.reshape(-1, 3), np.roll(corners, -1, 1).reshape(-1, 3)
    spots = [one[(one[:, 2] >= BARS[0]) & (one[:, 2] <= BARS[1])]]
    for z in BARS:
        cross = (one[:, 2] - z) * (two[:, 2] - z) < 0
        part = (z - one[cross, 2]) / (two[cross, 2] - one[cross, 2])
        spots.append(one[cross] + part[:, None] * (two[cross] - one[cross]))
    spots = np.concatenate(spots)
    report.at_least("22 corners and edges of our window bars that were looked at", len(spots), 40)
    report.at_least("22 nearest of our window bars to the axis, half width", half_widths(FRAME, spots).max(1).min(), BARS_CLEAR)


def measure_cab(path, out, tower):
    """The gates on the finished GLB. tower is our tower's GLB, as it is to stand round it."""
    model = glb.Glb(path)
    report, probe = measure.Report(), Probe(model)
    groups, paints = (json.loads((out / name).read_text(encoding="utf-8")) for name in ("cab_groups.json", "cab_paints.json"))
    write_images(model, out)
    gate_size(report, model, groups, LIMITS)
    over = {name: [count, BUDGET[name]] for name, count in groups.items() if count > BUDGET[name] + RESERVE.get(name, 0)}
    report.note("3 groups over their budget: built, budget", over)
    report.note("3 triangles that will go when these are at their budget", sum(count - budget for count, budget in over.values()))
    gate_materials(report, model)
    gate_faces(report, model)
    gate_winding(report, probe, fronts())
    gate_closed(report, probe, FRAME, OPENINGS)
    gate_place(report, model, FRAME, GLASS, ROOM)
    gate_wall(report, model)
    gate_sight(report, probe, FRAME, range(len(SIDES)), SIGHT)
    gate_bars(report, tower)
    gate_monitors(report, probe, FRAME, MONITORS, FREE_ONE)
    gate_things(report, model, things())
    gate_light(report, model, tuple(MONITORS))
    gate_shading(report, model, paints, PICTURED)
    gate_pictures(report, np.load(out / "cab-photos.npz"), READ, ())
    here = Path(__file__).resolve()
    files = (here, here.with_name("cab_cut.py"), REPO / "scenery" / "KSMF" / "manifest.json")
    gate_words(report, model, {*MATERIALS, *MONITORS, *SCREEN_PICTURES}, out / NAMES, files)
    report.write(out / "cab_measures.json")
    return report


# ================================================================ stills (brief, "Stills")
LOW_SUN = views.turn_of(255, AXIS), 6
VIEWS = {
    "01_opens_day": seen(FRAME, 2.0, -4, 60),
    "01_opens_low": seen(FRAME, 2.0, -4, 60, light=LOW_SUN),
    "01_opens_night": seen(FRAME, 2.0, -4, 60, night=True),
    "01b_west_day": seen(FRAME, 270, -4, 60),
    "01b_west_night": seen(FRAME, 270, -4, 60, night=True),
    "01c_east_day": seen(FRAME, 90, -4, 60),
    "02_desk_day": seen(FRAME, 316, -27, 60),
    "02_desk_night": seen(FRAME, 316, -27, 60, night=True),
    "06_chair": close(FRAME, (-0.20, -1.60, 1.26), (0.70, -2.06, 0.5), 55, (1000, 1000)),
    "07_radar_desk": close(FRAME, (-1.30, -1.80, 1.60), (-1.50, -2.70, 0.85), 75),
    "08_bearing_045": close(FRAME, (-2.35, 0.70, 1.60), (-3.15, 0.75, 0.88), 80),
    "08b_corner_352": close(FRAME, (-2.10, -1.70, 1.70), (-2.80, -2.35, 0.90), 80),
    "09_kitchen": close(FRAME, (1.40, 1.00, 1.70), (2.50, 1.95, 0.75), 85),
    "09b_shelf_145": close(FRAME, (1.10, 1.50, 1.25), (1.30, 3.00, 0.45), 80),
    "10_lights_and_landing": close(FRAME, (1.50, -1.80, 1.65), (2.15, -2.30, 0.92), 80),
    "10b_corner_208": close(FRAME, (2.60, 0.40, 1.60), (3.45, 0.55, 0.92), 80),
    "10c_stair": close(FRAME, (0.20, 0.35, 1.80), (0.90, -0.60, 0.20), 90),
    "12_plan": from_eye(FRAME) | {"eye": (0, 0, 2.7), "yaw": 0, "pitch": -90, "flat": 9.0, "size": (2000, 2000)},
}
VIEWS |= {f"03_turn_{b:03d}": seen(FRAME, b, -12, 62, (1200, 800)) for b in ((28 + 30 * k) % 360 for k in range(12))}
VIEWS |= {f"04_down_{b:03d}": seen(FRAME, b, -50, 80, (1200, 900)) for b in (0, 90, 180, 270)}
VIEWS |= {f"05_up_{b:03d}": seen(FRAME, b, 28, 80, (1200, 900)) for b in (85, 273)}
VIEWS |= {f"11_outside_{b:03d}": outside(FRAME, b, 40.0, EYE) for b in (20, 110, 200, 290)}
VIEWS |= {f"11_outside_{b:03d}_night": outside(FRAME, b, 40.0, EYE, night=True) for b in (20, 110, 200, 290)}
VIEWS |= {"11_outside_far": outside(FRAME, 270, 300.0, 50.0 - CARPET_HEIGHT)}

# Every device, panel and machine from half a metre, square to its face, and the backs of the monitors.
NEAR = {f"voice_{k}": place for k, place in enumerate(voice_places())}
NEAR |= {f"speaker_{k}": on_slope(slope, middle, OVER) for k, (slope, middle, *_) in enumerate(SPEAKERS)} | {"alarm": on_slope(*ALARM, 0.0)}
NEAR |= {name: monitor_place(FRAME, MONITORS, name) for name in MONITORS}
NEAR |= {f"radar_keys_{k}": facing(FRAME, *row, 55.0) for k, row in enumerate(RADAR_KEYBOARD_PLACES)}
NEAR |= {f"large_keys_{k}": facing(FRAME, *row, 55.0) for k, row in enumerate(LARGE_KEYBOARDS)}
NEAR |= {"computer_keys": facing(FRAME, COMPUTER_KEYS[0][0], COMPUTER_KEYS[0][1][0], 55.0)}
NEAR |= {f"telephone_{k}": place for k, place in enumerate(thing_places(TELEPHONES))}
NEAR |= {f"handset_{k}": place for k, place in enumerate(thing_places(HANDSETS))}
NEAR |= {"printer": facing(FRAME, (*PRINTER[0][:2], 0.87), PRINTER[1], 25.0)}
NEAR |= {f"panel_{group}_{k}": on_slope(row[1], row[2], OVER) for group, rows in PANELS.items() for k, row in enumerate(rows)}
FAMILIES = {"winds": WINDS, "clocks": CLOCKS, "jacks": JACKS, "pinks": PINKS, "trays": TRAYS, "machines": (FIRE, SILVER, BOARD_PLATE)}
NEAR |= {f"{name}_{k}": on_slope(*row, OVER) for name, rows in FAMILIES.items() for k, row in enumerate(rows)}
NEAR |= {f"plate_{name}": on_slope(*row[:2], OVER) for name, row in PLATES.items()}
NEAR |= {f"papers_{k}": facing(FRAME, (*row[1], DESK), row[3], 70.0) for k, row in enumerate(PAPERS)}
NEAR |= {"clipboard": facing(FRAME, CLIPBOARD[0], CLIPBOARD[1][0], 60.0), "cooktop": facing(FRAME, COOKTOP[0], COOKTOP[1][0], 60.0)}
NEAR |= {"toaster": facing(FRAME, (*TOASTER[0][:2], 0.85), TOASTER[1], 25.0)}
NEAR = {name.replace(", ", "_").replace(" ", "_"): place for name, place in NEAR.items()}
VIEWS |= {f"14_near_{name}": close(FRAME, place.world((0, 0.5, 0)), place.point, 62, (900, 700)) for name, place in NEAR.items()}
BACKS = {name: monitor_place(FRAME, MONITORS, name) for name in MONITORS if name != "monitor_250_lights"}
VIEWS |= {f"14_back_{name}": close(FRAME, at.world((0.25, -0.38, 0.30)), at.world((0, 0, -0.05)), 70, (900, 700)) for name, at in BACKS.items()}
ASIDE = {  # what no table above gives a look at: an eye, and what it looks at
    "extinguisher": ((2.75, 0.10, 0.75), (3.33, 0.39, 0.42)),
    "fan": ((-0.75, 1.30, 2.55), (-1.353, 1.811, 3.05)),
    "telephone_back": ((-0.35, 0.95, 1.30), (-0.88, 0.65, 0.95)),
    "radio_0": ((-2.93, -1.42, 1.28), (-3.12, -1.14, 0.84)),
    "radio_1": ((2.72, -0.80, 1.35), (3.05, -1.12, 1.10)),
    "radar_pole_304": ((-0.55, -2.45, 1.25), (-0.10, -3.00, 0.85)),
    "lip_122": ((-0.60, 2.20, 1.45), (0.10, 3.60, 0.78)),
}
VIEWS |= {f"14_near_{name}": close(FRAME, eye, target, 62, (900, 700)) for name, (eye, target) in ASIDE.items()}


def make(wanted, out):
    """Builds the cab from what cab_cut.py left, wrong on purpose where a gate is to be proved, and exports it."""
    views.clear_scene()
    groups, monitors = build(Cut(out / "cab-cut.npz", paint_of), wanted.leave_out_sill_side)
    for wrong, name, count in ((wanted.leave_out_a_fan, "fans", len(FANS)), (wanted.leave_out_a_jack_strip, "jack strips", len(JACKS))):
        if wrong:
            groups[name] = groups[name].only(slice(len(groups[name]) // count, None))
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
    parser.add_argument("--tower", type=Path, default=REPO / "scenery" / "KSMF" / "tower.glb", help="our tower, with its second glass and moved bars")
    parser.add_argument("--install", action="store_true", help="also copy the GLB into the mod folder and put its entry in manifest.json")
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLB already in --out")
    parser.add_argument("--draft", action="store_true", help="end well though a gate fails")
    parser.add_argument("--leave-out-sill-side", action="store_true", help="only to prove the gate that nothing is open downward: it must then fail")
    parser.add_argument("--share-a-monitor-material", action="store_true", help="only to prove the gate of the monitors: it must then fail")
    parser.add_argument("--leave-out-a-fan", action="store_true", help="only to prove the gate that counts the things: it must then fail")
    parser.add_argument("--leave-out-a-jack-strip", action="store_true", help="only to prove the same gate: it must then fail")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    out, tower = wanted.out.resolve(), wanted.tower.resolve()
    path = out / "cab.glb"
    if not wanted.no_build:
        make(wanted, out)
    report = measure_cab(path, out, tower)
    if wanted.views:
        render(path, out, wanted.views.split(","), Stage(FRAME, tower, TOWER_AXIS, tuple(MONITORS), VIEWS))
    if wanted.install:
        if report.failed:
            raise SystemExit("not installed: a gate failed")
        install(path, report, MOD, FRAME)
        report.write(out / "cab_measures.json")
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
