"""Builds KLAX's tower cab from what cab_cut.py left of DN's: tower cab by DN, cut, repainted and fitted into the measured tower.

Run it through scripts/scenery/blender-job.ps1, after cab_cut.py has written cab-cut.npz to the same --out, and with cab-names.txt laid beside it.
--no-build --install puts the measured GLB into scenery/KLAX, after tower.py has put the tower there.
The numbers are the brief's, docs/modelling/briefs/klax-cab.md: D is measured on DN's file, T is our tower's, W is worked out from the two, C is
chosen there.
Cab coordinates are metres, Z up from the carpet, with the origin on the tower's axis and +X on compass bearing 83.3.

Built here: sill, lining, ceiling, chairs, the stair's floor, what closes the counter round the sink, every screen with its housing and what it stands
on, doors, lamps, keyboards, machines and small things, each from its table below. The rest is DN's, cut and moved, in plain paints. Drawn here: every
screen but the wind display, the papers, the keys of the radar keyboards, granite, carpet and ceiling. Panels, keyboards and the wind display carry
the photos of DN's that cab_cut.py kept.
"""

import argparse
import json
import math
import sys
from dataclasses import dataclass, replace
from itertools import pairwise
from pathlib import Path

import bmesh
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
    KNOB_SIDES,
    LAMP_BODY,
    OFFICE_INNER,
    OFFICE_OUTER,
    SEAT_TOP,
    TRAY,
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
    build_lamps,
    build_office_monitors,
    build_radar_keyboards,
    chair_collars,
    framed,
    key,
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
    before_the_eye,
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
    GRAIN,
    SILL_PIECE,
    Cut,
    Frame,
    Paintwork,
    Parts,
    Place,
    Soup,
    along,
    area,
    build_carpet,
    ceiling_and_strip,
    corner_shading,
    facing,
    finish,
    flat,
    from_solid,
    half_widths,
    held,
    join,
    laid,
    once,
    outline,
    plain,
    plates_round,
    ray,
    sill_ring,
    to_hex,
    to_object,
    tree_of,
    upright_face,
    weld,
)
from common.cab_screens import (
    AMBER,
    DIGIT_GROUND,
    DIGIT_RED,
    GREY_BAR,
    LIGHTEST,
    Sheet,
    Sheets,
    TilePaints,
    build_monitor,
    draw_all,
    draw_clearance,
    draw_desk,
    draw_flow,
    draw_info,
    draw_pictures,
    draw_radar,
    draw_screens,
    draw_tiles,
    draw_visual_range,
    fitted,
    monitor_place,
    picture_over,
    picture_place,
    waves,
)
from common.mesh import normalised, tube

# ================================================================ place
AXIS = 83.3  # bearing of +X, and of the tower model's own (C)
EYE = 1.76  # 78.86 m above the ground (C)
CARPET_HEIGHT = 77.10  # above the tower's ground (C)
# Bearings of the middles of our tower's sides, long and short in turn, and how much farther from the axis than the first each stands (T).
SIDES, FARTHER = tuple((83.3 + 45 * k) % 360 for k in range(8)), (0.0, 0.79) * 4
FRAME = Frame(AXIS, EYE, CARPET_HEIGHT, SIDES, FARTHER)

# ================================================================ our tower round it (T)
GLASS = Glass(foot=(0.55, 4.97), lean=0.267, head=3.10)
ROOF_WITHIN = 4.90  # nothing of our tower stands within this half width between the stair's floor and the glass foot

# ================================================================ sill, lining and ceiling (brief, "Refitting")
# Levels hold metres from the axis to a long side and to a short one, and the height.
BEVEL = 0.005  # of the sill's inner top edge
SILL = ((4.70, 5.49, 0.53), (4.945, 5.735, 0.53), (4.955, 5.745, 0.57), (4.70, 5.49, 0.57))
SILL_EDGE = 2  # which of these is its outer edge, close to our glass
LINING, LINING_ROWS = (4.90, 5.69), (-0.14, 0.004, 0.53)  # and the heights at which it is cut for its shading: the carpet's among them
# Closes the stair over our tower's roof. A level face that ends close behind our tower's wall shows on it from outside as a row of dots, so the
# level part ends well before the wall, on the stair's side behind the stair's own wall, and a rim rises from there to the lining, turned away from
# whoever stands outside.
STAIR_FLOOR = (4.66, 5.45, -0.14)
STAIR_RIM = (4.90, 5.69, -0.02)  # the rim's upper edge
STAIR_SIDE, STAIR_WALL = 4, 4.72  # the stair's side by its number in SIDES, and how far out the level part goes there (D)
LOWEST = -0.15  # nothing of the cab is lower
# The edge of the ceiling, and where the strip that falls from it ends: a little over our glass head, or from outside a slit of sky shows under it.
CEILING, STRIP_FOOT = (5.30, 6.09, 3.14), (5.639, 6.419, 3.104)
TOP = 3.17  # nothing of the cab is higher
ROOM = Room(wall=4.96, sill=(SILL[SILL_EDGE][2], SILL[SILL_EDGE][0]), ceiling=CEILING[2], top=TOP)

# ================================================================ the mod folder (brief, "Place")
VERSION, OTHERS_VERSION = "1.1.0", "1.0.0"  # with the cab, and what the airport's other scripts leave: they name none
AUTHOR = "TowerCab 3D. Tower cab by DN"
ENTRY = {
    "id": "cab",
    "role": "cab",
    "author": "DN",
    "modelFile": "cab.glb",
    "scale": 1,
    "position": {"lat": 33.944001, "lon": -118.403819, "height": CARPET_HEIGHT, "rotation": AXIS},  # the tower's own origin, digit for digit
}
MOD = Mod(REPO / "scenery" / "KLAX", "KLAX", ENTRY, VERSION, OTHERS_VERSION, AUTHOR, camera_height=74.9)

# ================================================================ what the eye sees (brief, gates 5 to 8 and 10)
OPENINGS = Openings(down=14.0, down_beside=24.0, free=(0.0, 9.6), up=14.8, lowest=2.75)
VIEW_FREE, VIEW_BARRED = (-2.0, 0.0), ((74, 101), (280, 290))  # and between these angles, but for the stacked screens and the coffee machine
LONG_SIGHT, SHORT_SIGHT = (0, 2, 6), (1, 7)  # sides with a desk along the window, by their number in SIDES
LONG_FREE, SHORT_FREE = 10.6, 9.1  # how far down one sees over it, degrees
FRONT_83 = 4.15  # metres from the axis to the doors under the desk on bearing 83.3 (D)
SIDE_BARE, SILL_SEEN, SILL_WIDE = 5, (11.8, 14.0), 8  # the side without a desk, how far down from the eye its sill lies, and degrees to each side (T)

# ================================================================ DN's room (D)
RAISED = 0.24  # height of the carpet between the middle desks
STAIR_WHITE = -2.60  # his white walls beyond this X stand round the stair
# Half width beyond which his white faces are the backs of the window desks, which only a viewer outside sees, and within which they are the insides
# of the middle desks (C).
BACKS, INSIDES = 4.60, 2.50
EDGES, EDGES_WITHIN = (0.84, 0.97), 4.35  # between these heights and within this half width they are the ends of desks, seen in the joints
# The hole in the counter, a millimetre wider than the sink's edge: its corners, in order, and a height just under the counter's top.
SINK_HOLE, SINK_Z = ((-3.022, 1.457), (-3.022, 1.837), (-3.402, 1.837), (-3.402, 1.457)), 0.958
SINK_UNDER, SINK_BEYOND = (0.010,) * 4, 0.050  # how far a plate reaches in under the sink's edge and out under the counter (C)

# ================================================================ the chairs: middle of the foot ring, floor, bearing the sitter faces (D)
CHAIRS = (
    (3.546, 0.048, 0.0, 77.0),
    (3.048, -2.840, 0.0, 129.0),
    (0.106, -2.430, 0.0, 167.0),
    (-0.876, -2.628, 0.0, 167.0),
    (-2.570, 2.917, 0.0, 352.0),
    (-0.269, 0.478, RAISED, 352.0),
)
MASTER = 2  # which of them is cut
FOOT_RING_BOX = (0.511, 0.511, 0.022, 0.233)  # its length, breadth and height, and the height of its middle over the floor
GRID, GRID_STEPS = 0.50, 10  # metres: the squares the room is cut into for its shading, and how many of them lie on each side of the axis (C)
FLAT = 0.002  # radians: faces of the room that lie so close to one plane are one
NEEDLE = 5e-5  # metres: a narrower triangle draws nothing, and Blender loses its normals on the way out (C)
FLAT_THINGS = (  # groups that lie or hang flat on the room: its shading is taken without them
    *("louvred doors", "jack plates", "wall plates", "papers", "clipboard", "pens and tape"),
    *("radar keyboards", "surface keyboards", "white keyboard", "keyboards and mice"),
)

# ================================================================ triangles (brief): budget of each group, and what it is cut to
BUDGET = {  # a row of the brief that holds several groups is shared out among them
    "chairs": 45_000,
    "louvred doors": 17_000,
    "lamps": 5_300,
    "tracks": 260,
    "light panels": 40,
    "discs": 200,
    "strip screens": 900,
    "radar monitors": 2_800,
    "surface screens": 2_000,
    "camera screens": 500,
    "information screens": 1_300,
    "taxi screens": 550,
    "flow and weather screens": 550,
    "briefing screen": 900,
    "scales screen": 900,
    "clearance screens": 500,
    "voice screens": 4_200,
    "wall clock": 60,
    "wind displays": 300,
    "radar keyboards": 7_400,
    "surface keyboards": 3_300,
    "white keyboard": 900,
    "keyboards and mice": 1_400,
    "visual range": 900,
    "wind shear boxes": 300,
    "desk telephone": 2_430,
    "paper tray": 220,
    "strip printers": 780,
    "strip holders": 320,
    "clearance rack": 900,
    "toaster oven": 400,
    "coffee machine": 4_000,
    "sink": 3_000,
    "white coffee machine": 1_500,
    "wall plates": 850,
    "extinguisher": 900,
    "computer case": 20,
    "microwave": 330,
    "blue bin": 450,
    "clipboard": 100,
    "binoculars": 380,
    "light gun": 420,
    "pens and tape": 1_300,
    "desk lamp": 400,
    "jack plates": 2_600,
    "papers": 6,
    "room": 12_000,
    "sill": 800,
    "ceiling": 100,
    "monitors": 88,
}
RESERVE = {"chairs": 12_654}  # of 14,000
LIMITS = Limits(triangles=145_000, bytes=8_500_000, materials=51, images=16, pixels=1024, budget=BUDGET, reserve=RESERVE)
CUT_TO = {  # each one thing
    "chairs": 7_290,  # seat and back count with the number they had before they were rounded
    "desk telephone": 2_430,
    "coffee machine": 4_000,
    "sink": 2_992,
    "extinguisher": 870,  # its bracket is new
    "binoculars": 380,
    "light gun": 420,
}

# ================================================================ paint
MATERIALS = {  # base colour and roughness (brief)
    "cab_plain": ("#FFFFFF", 0.80),
    "cab_metal": ("#FFFFFF", 0.45),
    "carpet": ("#FFFFFF", 0.95),
    "laminate": ("#FFFFFF", 0.70),
    "ceiling": ("#FFFFFF", 0.95),
    "pictures": ("#FFFFFF", 0.60),
    "screens": ("#14191C", 0.80),
}
# White and cream are darker than the author's: held to the brief's rows they were the lightest things in the room, before every screen (C).
WHITE, DARK, METAL, SCREEN, SINK, POT, DIAL = "#A9AAA8", "#2A2C2E", "#9A9C9E", "#14191C", "#B4B6B7", "#2A3338", "#1B1C1E"
CONSOLE, HOUSING, PALE, BLACK, CREAM = "#6A6C6E", "#838486", "#9EA3A6", "#232426", "#AAA18F"
CUPBOARD, GRANITE, STAIR, STAIR_DARK = "#8A8D8F", "#5A5D60", "#BBBCBA", "#17191B"
CARPET, CEILING_PAINT, SILL_PAINT, LAMP, PANEL_OFF = "#2C3338", "#434547", "#5A5D60", "#3A3C3E", "#8F9498"
KEYBOARD, COFFEE_PAINT, COFFEE_LID, CLIPBOARD_PAINT = "#17181A", "#9A9D9E", "#A9ACAD", "#A98A66"
SLAT_UNDER = "#5E6163"  # the openings under the doors' slats: a dark line from the eye, not a black one (C)
WHITE_KEYBOARD_BODY = "#D3D4D1", "#959694"  # the paint the shared function gives the white keyboard's body, and what stands for it here (C)
SEAT, CUSHION, SHELL = "#8DA3B5", "#8DA3B6", "#8DA3B4"  # of the chairs: one paint to the eye, three for the script, which rounds the cushion alone
FOOT_RING = ("#E1E1E1", "#F6FCFC")  # DN's two paints of a chair's foot ring
PLAIN = {  # DN's own plain paints by the hex his file stores (brief)
    "#E4E4E4": CUPBOARD,
    "#606060": CONSOLE,
    "#FFFFFF": WHITE,
    "#000000": BLACK,
    "#686868": CONSOLE,
    "#838383": HOUSING,
    "#383838": LAMP,
    "#ACC4DD": SEAT,
    "#0000FF": "#2F4F86",
    "#FFFFF8": CREAM,
    "#F5ECCB": CREAM,
    "#B2B2B2": PALE,
}
PLAIN_OF = {  # and where a group wants another
    ("chairs", "#8FBDDB"): CUSHION,
    ("chairs", "#9CB4CD"): SHELL,
    ("coffee machine", "#BCBCBC"): METAL,
    ("coffee machine", "#C4C4C4"): COFFEE_PAINT,
    ("desk telephone", "#E7E2D1"): PALE,  # its display, which is off
    ("room", "#B2B2B2"): "#B4B9BC",  # the panel before the stair and nothing else: in PALE it was too dark for a wall of the stair
}
CLEAR = {"coffee machine": POT}  # what stands for the see-through things that are built opaque
CHROMA_MOST, LIGHT_LEAST, LIGHT_MOST = 40.0, 25.0, 85.0  # what any other of his paints is held to (brief)
PINK_CHROMA = 30.0  # and the pink labels, as San Jose's: at 40 they drew the eye before the screens
RED = held(textures.to_linear(textures.rgb("#CB0000")), CHROMA_MOST, (LIGHT_LEAST, LIGHT_MOST))
GREEN = held(textures.to_linear(textures.rgb("#3C9A44")), 26.0, (LIGHT_LEAST, 42.0))  # the ball pads' keys: at 40 and 57 they drew the eye (C)
PINK = held(textures.to_linear(textures.rgb("#EF4F85")), PINK_CHROMA, (LIGHT_LEAST, LIGHT_MOST))
CHAIR = Chair(member=MASTER, middle=CHAIRS[MASTER][:2], faces=CHAIRS[MASTER][3], cushion=CUSHION, post=HOUSING, most=CUT_TO["chairs"])
PICTURES = (  # first and last number of his pictures, and what stands for them: material and paint (brief, "Pictures")
    (99, 99, "laminate", GRANITE),
    (101, 101, "carpet", CARPET),
    (214, 214, "cab_plain", "#A5292B"),
    (274, 278, "cab_metal", METAL),
    (351, 351, "cab_metal", METAL),
    (766, 766, "cab_plain", STAIR_DARK),
)
DEVICE_PAINTS = DevicePaints(
    console=CONSOLE, housing=HOUSING, white=WHITE, dark=DARK, black=BLACK, metal=METAL, screen=SCREEN, orange=CREAM
)
# Beside the cut, never in the repo: the SHA-256 of each name of a person or maker that the gate looks for, in small letters, one a line.
NAMES = "cab-names.txt"

# ================================================================ the monitors (brief, "Monitors"; D, moved)
# Middle; wide and high; the bearing it faces and how far it leans back, degrees. The last word of a name is its kind and that of its picture.
MONITORS = {
    "monitor_013_radar": ((1.901, 4.454, 1.166), (0.432, 0.324), (123.4, 2.7)),
    "monitor_020_surface": ((2.162, 4.328, 1.044), (0.414, 0.336), (165.3, 15.0)),
    "monitor_022_strips": ((2.153, 3.906, 1.098), (0.577, 0.378), (180.2, 70.6)),
    "monitor_030_radar": ((2.926, 3.921, 1.218), (0.432, 0.324), (209.8, 6.9)),
    "monitor_041_taxi": ((3.744, 3.449, 1.218), (0.509, 0.266), (222.0, 10.0)),
    "monitor_047_info": ((4.118, 3.049, 1.218), (0.545, 0.316), (233.3, 0.0)),
    "monitor_063_radar": ((4.240, 1.556, 1.174), (0.432, 0.324), (281.4, 8.4)),
    "monitor_069_surface": ((4.090, 1.074, 1.158), (0.414, 0.336), (263.7, 4.9)),
    "monitor_078_scales": ((4.442, 0.442, 1.547), (0.331, 0.277), (263.3, 4.2)),
    "monitor_085_flow": ((4.435, -0.119, 1.551), (0.660, 0.278), (263.3, 0.0)),
    "monitor_085_strips": ((4.340, -0.103, 1.190), (0.577, 0.378), (263.3, 30.0)),
    "monitor_094_info": ((4.276, -0.819, 1.529), (0.545, 0.316), (264.5, 0.0)),
    "monitor_096_flow": ((3.978, -0.880, 1.165), (0.588, 0.247), (253.1, 0.0)),
    "monitor_104_weather": ((4.004, -1.475, 1.159), (0.605, 0.265), (275.4, 0.0)),
    "monitor_110_radar": ((4.347, -2.195, 1.082), (0.432, 0.324), (254.9, 6.6)),
    "monitor_118_cameras": ((4.038, -2.742, 1.219), (0.414, 0.335), (255.4, -10.5)),
    "monitor_127_taxi": ((3.618, -3.403, 1.046), (0.509, 0.266), (293.3, -5.0)),
    "monitor_135_radar": ((3.134, -4.017, 1.083), (0.432, 0.324), (305.4, 6.6)),
    "monitor_143_strips": ((2.296, -3.923, 1.148), (0.577, 0.378), (353.3, 60.0)),
    "monitor_152_surface": ((1.677, -4.358, 1.045), (0.414, 0.336), (7.8, 15.0)),
    "monitor_158_radar": ((1.189, -4.309, 1.076), (0.432, 0.324), (15.1, 7.2)),
    "monitor_164_surface": ((0.250, -1.507, 1.387), (0.414, 0.336), (355.7, 15.0)),
    "monitor_166_strips": ((0.520, -3.923, 1.148), (0.577, 0.378), (353.3, 60.0)),
    "monitor_170_info": ((0.222, -4.415, 1.057), (0.545, 0.316), (17.0, 0.0)),
    "monitor_183_radar": ((-0.245, -1.502, 1.405), (0.432, 0.324), (353.3, 7.8)),
    "monitor_183_strips": ((-0.664, -3.923, 1.148), (0.577, 0.378), (353.3, 60.0)),
    "monitor_183_surface": ((-0.727, -4.444, 1.045), (0.414, 0.336), (355.7, 15.0)),
    "monitor_189_radar": ((-1.222, -4.439, 1.071), (0.432, 0.324), (353.3, 7.8)),
    "monitor_196_info": ((-1.825, -4.411, 1.027), (0.545, 0.316), (8.3, 0.0)),
    "monitor_203_taxi": ((-2.406, -4.306, 1.074), (0.509, 0.266), (8.3, 10.0)),
    "monitor_208_cameras": ((-1.185, -1.701, 1.314), (0.414, 0.335), (21.0, 0.0)),
    "monitor_213_surface": ((-3.284, -4.015, 1.078), (0.414, 0.336), (40.9, 12.7)),
    "monitor_223_radar": ((-3.949, -3.335, 1.070), (0.432, 0.324), (38.6, 5.5)),
    "monitor_235_info": ((-3.334, -1.825, 1.214), (0.545, 0.316), (89.5, 0.0)),
    "monitor_245_clearance": ((-3.183, -1.045, 1.202), (0.388, 0.249), (84.1, 0.0)),
    "monitor_261_clearance": ((-3.116, -0.111, 1.276), (0.388, 0.249), (83.3, 0.0)),
    "monitor_326_desk": ((-2.296, 4.489, 1.059), (0.430, 0.360), (158.3, 0.0)),
    "monitor_332_info": ((-1.691, 4.294, 1.114), (0.545, 0.316), (179.2, 0.0)),
    "monitor_333_surface": ((-0.574, 1.532, 1.315), (0.414, 0.336), (179.9, -0.6)),
    "monitor_340_radar": ((-1.043, 4.455, 1.084), (0.432, 0.324), (123.4, 2.7)),
    "monitor_343_strips": ((-0.721, 3.918, 1.118), (0.577, 0.378), (174.1, 70.7)),
    "monitor_347_surface": ((-0.521, 4.506, 1.044), (0.414, 0.336), (171.6, 15.0)),
    "monitor_350_radar": ((-0.081, 1.485, 1.326), (0.432, 0.324), (177.6, -7.8)),
    "monitor_359_info": ((0.430, 4.294, 1.114), (0.545, 0.316), (179.2, 0.0)),
}
FREE_ONES = ("monitor_183_radar", "monitor_164_surface")  # nothing stands before these as seen from the eye
# These have a device before them within half a metre, a strip screen or the telephone (D): a gate looks at each from this near. Metres.
CROWDED = dict.fromkeys(("monitor_020_surface", "monitor_183_surface", "monitor_208_cameras", "monitor_347_surface"), 0.20)
CROWDED["monitor_013_radar"] = 0.06  # the surface screen on 20 stands 0.083 m before the right part of this one (C)


@dataclass(frozen=True)
class Housing:
    """A flat housing about the middle of its screen, in metres: right, forward and up."""

    outer: tuple  # left, foot, right and head of its front
    depths: tuple  # its back and its front
    hump: tuple  # left, foot, right and head of what stands out behind
    hump_back: float  # and how far back that reaches
    paint: str


@dataclass(frozen=True)
class Stand:
    """What holds a screen: an upright neck from inside or behind its housing down to a plate on the desk, with an arm where it stands farther off."""

    into: tuple  # where the neck ends, forward and up of the screen's middle
    neck: tuple  # half its width and depth
    plate: tuple  # half the plate's width and depth, and how far forward of the neck its middle lies
    paint: str


HOUSINGS = {  # by kind (D, without DN's sideways lean)
    "radar": Housing((-0.235, -0.212, 0.235, 0.180), (-0.035, 0.004), (-0.218, -0.141, 0.218, 0.155), -0.077, LAMP),
    "surface": Housing((-0.2235, -0.1850, 0.2235, 0.1850), (-0.039, 0.003), (-0.195, -0.082, 0.195, 0.147), -0.077, HOUSING),
    "cameras": Housing((-0.2235, -0.1850, 0.2235, 0.1850), (-0.039, 0.003), (-0.195, -0.082, 0.195, 0.147), -0.077, HOUSING),
    "info": Housing((-0.284, -0.170, 0.331, 0.170), (-0.014, 0.004), (-0.244, -0.133, 0.244, 0.150), -0.053, HOUSING),
    "taxi": Housing((-0.259, -0.153, 0.259, 0.138), (-0.013, 0.003), (-0.211, -0.079, 0.211, 0.063), -0.036, HOUSING),
    "flow": Housing((-0.350, -0.159, 0.350, 0.159), (-0.017, 0.003), (-0.120, -0.070, 0.120, 0.070), -0.045, LAMP),
    "weather": Housing((-0.3205, -0.1505, 0.3205, 0.1505), (-0.017, 0.003), (-0.120, -0.070, 0.120, 0.070), -0.045, LAMP),
    "clearance": Housing((-0.205, -0.164, 0.205, 0.136), (-0.027, 0.003), (-0.115, -0.082, 0.115, 0.078), -0.045, "#666C72"),
}
SMALLER = {"monitor_096_flow": (-0.312, -0.1415, 0.312, 0.1415)}  # the front of a housing that is smaller than the others of its kind (D)
GAP, BEZEL = 0.003, 0.002  # metres the frame stands clear of the picture, and its bevel (C)
VENTS, VENT_HIGH, VENT_WIDE = (-0.6, -0.2, 0.2, 0.6), 0.008, 0.55  # dark slits behind: heights and width as parts of the hump's, metres high (C)
RADAR_KEYS = (-0.020, -0.202, 0.095, -0.184), (-0.004, 0.018, 0.040, 0.062, 0.084), 0.0045  # the dark strip under the picture; its keys (D, C)
INFO_STRIP = (0.279, -0.165, 0.327, 0.165), (0.110, 0.082, -0.030, -0.052, -0.074, -0.096, -0.118), 0.0060  # beside the picture (D, C)

# The six strip screens have no frame of their own: the picture fills the front as wide as it is (D).
STRIP_BODY = (-0.2885, -0.048, -0.223), (0.2885, 0.0, 0.189)  # two corners: right, forward, up
STRIP_BACK = (-0.211, -0.090, -0.084), (0.212, -0.046, 0.144)
STRIP_SILL = -0.1895  # under this height the front is a pale strip with two windows and a knob
STRIP_WINDOWS, STRIP_KNOB = ((-0.262, -0.2125, -0.226, -0.1995), (-0.055, -0.2125, 0.055, -0.1995)), (0.1735, -0.206, 0.0090, 0.0190)
# The wedge under a strip screen: from which height to which of the screen it reaches, half its width, and how far behind the picture it ends (C).
WEDGES = dict.fromkeys((name for name in MONITORS if name.endswith("_strips")), (-0.130, 0.150)) | {"monitor_085_strips": (-0.205, -0.120)}
WEDGE_WIDE, WEDGE_INTO = 0.190, -0.055

# ================================================================ what the screens stand on (brief, "Refitting"; C)
LOW, POST = (0.090, 0.016), (0.015, 0.015)  # half width and depth of the neck of a monitor close over the desk, and of a post
STANDS = {  # by kind, then by name where one stands otherwise
    "radar": Stand((-0.055, -0.120), LOW, (0.100, 0.060, -0.010), LAMP),
    "surface": Stand((-0.055, -0.060), LOW, (0.095, 0.060, -0.050), HOUSING),
    "cameras": Stand((-0.055, -0.060), (0.040, 0.016), (0.100, 0.070, 0.0), HOUSING),
    "info": Stand((-0.062, 0.039), (0.025, 0.015), (0.115, 0.080, 0.035), HOUSING),
    "taxi": Stand((-0.046, 0.025), (0.025, 0.014), (0.118, 0.085, 0.035), CONSOLE),
    "flow": Stand((-0.050, 0.040), (0.025, 0.014), (0.090, 0.055, -0.010), LAMP),
    "weather": Stand((-0.050, 0.040), (0.025, 0.014), (0.090, 0.055, -0.010), LAMP),
    "clearance": Stand((-0.050, -0.040), (0.050, 0.014), (0.115, 0.080, 0.035), "#666C72"),
    "scales": Stand((-0.032, 0.040), POST, (0.060, 0.060, 0.0), CONSOLE),
    "monitor_013_radar": Stand((-0.330, 0.000), (0.020, 0.015), (0.038, 0.035, 0.0), LAMP),  # between the keyboard under it and the desk's edge
    "monitor_030_radar": Stand((-0.175, 0.000), (0.020, 0.015), (0.060, 0.035, 0.0), LAMP),  # behind the pad with the ball
    "monitor_085_flow": Stand((-0.105, 0.030), POST, (0.060, 0.060, 0.0), CONSOLE),  # behind the strip screen under it
    "monitor_094_info": Stand((-0.062, 0.050), POST, (0.060, 0.060, 0.0), CONSOLE),
    "voice": Stand((-0.055, -0.080), (0.060, 0.018), (0.110, 0.070, 0.0), HOUSING),
    "voice over an edge": Stand((-0.092, 0.030), (0.060, 0.012), (0.090, 0.055, -0.045), HOUSING),
    "voice over a keyboard": Stand((-0.160, -0.050), (0.030, 0.015), (0.070, 0.040, -0.014), HOUSING),
    "wind": Stand((-0.022, 0.020), POST, (0.060, 0.050, 0.010), CONSOLE),
    "wind shear": Stand((-0.095, -0.130), (0.060, 0.020), (0.090, 0.035, 0.0), CONSOLE),
    "visual range": Stand((-0.040, -0.030), (0.080, 0.018), (0.095, 0.035, 0.0), CREAM),
    "wall clock": Stand((-0.050, -0.060), POST, (0.060, 0.060, 0.0), CONSOLE),
}
PLATE_HIGH, PLATE_LESS = 0.010, 0.006  # metres a plate is high, and its upper edge is set in
ARM_FROM, ARM_HIGH, ARM_ENDS = 0.10, 0.030, 0.040  # a neck farther behind the picture than this gets an arm, so high, that ends so far behind it
DESK_FROM, DESK_LEAST = 1.25, 0.80  # heights between which a desk is looked for
# How far inside the edge of a thing the desk under it is asked, and from which difference on it stands on two parts of a desk.
DESK_INSET, DESK_STEP = 0.003, 0.020

# ================================================================ office monitors (D): the shape but for its neck, which reaches down to the desk
OFFICE = {"monitor_326_desk": ((0.235, 0.200), (0.218, 0.183)), "monitor_078_scales": (OFFICE_OUTER, OFFICE_INNER)}
ON_A_POST, OFFICE_FOOT = "monitor_078_scales", "#A5A6A8"  # the one without the shared foot, and the paint by which that is told

# ================================================================ voice screens (D): middle of the picture, the bearing it faces, its lean back
VOICES = (
    ((-3.529, -3.511, 1.100), (34.6, -2.8)),
    ((3.298, 3.662, 1.105), (214.5, -2.8)),
    ((2.510, -4.205, 1.094), (312.3, -2.8)),
    ((-0.293, -4.275, 1.031), (347.6, -2.8)),
    ((-0.051, 4.312, 0.999), (167.9, 1.4)),
    ((4.196, 2.014, 1.105), (274.1, -13.9)),
    ((4.186, -1.759, 1.098), (274.1, -13.9)),
    ((4.196, 2.403, 1.105), (274.1, -13.9)),
    ((1.118, 4.225, 1.100), (167.9, 1.4)),
    ((0.712, -4.275, 1.100), (347.6, -2.8)),
    ((-3.192, -2.273, 1.202), (57.3, -2.8)),
    ((-3.228, -0.591, 1.267), (82.7, -2.8)),
    ((2.121, 1.735, 1.290), (69.3, 26.3)),  # these two as the pair on bearings 122 and 123: one leans back, one stands (C)
    ((1.803, 1.489, 1.275), (171.7, -2.8)),
    ((1.690, -1.338, 1.295), (347.6, -2.8)),
    ((2.014, -1.643, 1.281), (83.7, 21.1)),
)
VOICE_STANDS = {3: "voice over a keyboard", 12: "voice over an edge", 15: "voice over an edge"}  # which of them stand otherwise than the rest
ON_THE_RACK, RACK_TOP, RACK_BLOCK = 11, 1.112, (0.060, 0.030)  # the one over the clearance rack, that one's height, and half a block between them
VOICE_OUTER, VOICE_DEPTHS = (-0.1690, -0.1410, 0.1640, 0.1510), (-0.104, 0.003)  # left, foot, right, head; back and front
VOICE_SIZE, VOICE_HOLE = (0.189, 0.145), (-0.0975, -0.0755, 0.0975, 0.0755)
VOICE_PLATE, VOICE_PLATE_OVER = (-0.1470, -0.1190, 0.1420, 0.1290), 0.0015  # the dark plate round the picture, and metres before the front
VOICE_SCREWS, VOICE_SCREW = tuple((x, z) for x in (-0.137, 0.132) for z in (-0.109, 0.119)), 0.0048
VOICE_SLOTS = (-0.074, -0.042), tuple(-0.099 + 0.026 * k for k in range(9)), (0.022, 0.011)  # on both sides: forward, up, deep and high

# ================================================================ wind displays (D): middle of the picture, the bearing it faces, its lean back
WINDS = ((3.270, 3.905, 1.113), (218.3, 0.0)), ((3.425, -3.720, 1.078), (300.8, 0.0))
WIND_SIZE = (0.156, 0.113)
WIND = (-0.1000, -0.0820, 0.1000, 0.0740), (-0.0795, -0.0580, 0.0795, 0.0580), (-0.0060, 0.0030, 0.0), 0.0015  # as framed takes a screen
WIND_BACK = (-0.0780, -0.0280, -0.0570), (0.0780, -0.0055, 0.0560)
WIND_KNOBS, WIND_LAMP = ((-0.0754, -0.0690, 0.0061, 0.0076), (0.0751, -0.0690, 0.0061, 0.0076)), ((0.0, -0.0690), 0.0032)  # right, up, radius, height

# ================================================================ visual range panels (D): middle of the plate, the bearing it faces, its lean back
RANGES = ((4.084, -3.029, 1.023), (308.4, 32.7)), ((3.883, 3.209, 0.965), (226.3, -1.2))
RANGE_PLATE, RANGE_FOOT = (0.2371, 0.1621), -0.004
RANGE_BODY = (-0.1040, -0.0600, -0.0610), (0.1020, -0.0030, 0.0570)
RANGE_KEYS = ((-0.0545, -0.0800, 0.0545, -0.0065, 0.0061), (0.0555, -0.0610, 0.1030, -0.0345, 0.0061))  # left, foot, right, head, height
RANGE_KNOBS = ((-0.0948, -0.0364, 0.0064, 0.0128, BLACK), (-0.0700, -0.0558, 0.0064, 0.0128, BLACK), (-0.0670, -0.0346, 0.0048, 0.0090, PALE))
RANGE_SCREEN = (0.0, 0.027), (0.196, 0.050)  # the digits: right and up of the plate's middle, wide and high

# ================================================================ the wall clock's digits (D, moved with its housing): middle, faces and leans, size
CLOCK, CLOCK_SIZE = ((4.3657, -1.4938, 1.4139), (265.0, 8.0)), (0.36, 0.09)
# The extinguisher's bracket on the lining: two corners each of its plate and of the arm that ends in the bottle (C).
BRACKET = ((-4.901, 2.915, 0.260), (-4.886, 3.005, 0.440)), ((-4.888, 2.940, 0.335), (-4.750, 2.980, 0.365))

# ================================================================ cupboard doors under the desks (D)
# A row is one wall: the bearing it stands on, metres from the axis to its front, and the height its cupboards count from. Then, for each cupboard,
# how far its right edge lies to the left of the wall's middle, as somebody before it sees it, and its doors. DN's 20th tall door is hidden behind
# its neighbour on bearing 38 and is not built.
BOTH, SHORT_ONE, LOW_TALL = ("tall", "short"), ("short",), ("lower tall", "short")
CUPBOARDS = (
    (83.3, 4.1509, 0.067, ((-2.7157, BOTH), (-1.4430, BOTH), (-0.0700, BOTH), (1.3560, BOTH))),
    (173.3, 4.1550, 0.067, ((-2.7600, BOTH), (-1.4880, BOTH), (-0.1150, BOTH), (1.3110, BOTH))),
    (353.3, 4.1545, 0.067, ((-2.7120, BOTH), (-1.3440, BOTH), (-0.0200, BOTH), (1.3600, BOTH))),
    (128.3, 4.8558, 0.067, ((-1.7830, BOTH), (-0.3560, BOTH))),
    (38.3, 4.8551, 0.067, ((-1.0790, SHORT_ONE), (-0.4250, BOTH))),
    (353.3, 1.1879, 0.308, ((-1.7610, LOW_TALL), (-0.3880, LOW_TALL))),
    (173.3, 1.3377, 0.308, ((-1.1610, LOW_TALL), (0.2120, LOW_TALL))),
)


@dataclass(frozen=True)
class Door:
    """A door of a cupboard, right and up of the cupboard's right edge and foot, in metres."""

    box: tuple  # left, foot, right, head
    columns: tuple  # the middles of its two columns of slats
    slats: tuple  # how many a column has, and the heights of the lowest and the highest
    handle: float  # the middle of its handle
    hinges: tuple  # right of the cupboard's edge, then the heights of both
    plate: bool  # whether it has the plate with three slots, and a socket under it


SHORT_DOOR = Door((-0.6857, 0.0484, -0.0476, 0.7341), (-0.2520, -0.4545), (8, 0.1350, 0.3951), -0.1009, (-0.6690, 0.1670, 0.3275), True)
TALL_DOOR = Door((-1.3239, 0.0484, -0.6857, 0.7341), (-0.9170, -1.1195), (16, 0.1350, 0.6850), -0.7549, (-1.3190, 0.1670, 0.6245), False)
DOORS = {"short": SHORT_DOOR, "tall": TALL_DOOR, "lower tall": replace(TALL_DOOR, slats=(15, 0.1350, 0.6475))}
DOOR_THICK = 0.002  # metres it stands before the wall (C)
# Where it is cut for its shading, in parts of its width and height: no corner lies under a slat, a handle or a plate, where it would be black (C).
DOOR_GRID = (0.0, 0.21, 0.52, 0.84, 1.0), (0.0, 0.33, 0.66, 1.0)
# The joint round a door is a dark line before its front, as wide as this: let in, half of it would hide and break into dashes (C).
JOINT_WIDE = 0.0030
OVER = 0.0008  # metres a flat spot or line stands before the face it lies on (C)
SLAT, SLAT_RIDGE = (0.0543, 0.01215, 0.0072), (0.0420, -0.0055)  # half as wide and as high, and how deep (D); half its ridge, and how low it lies (C)
SLAT_END = ((0.0, -0.10), (0.0022, 0.50), (0.0075, 0.88), (0.0150, 1.0))  # its rounded end: in from the side, and up in parts of half its height (C)
HANDLE, HANDLE_UP, LOCK = (0.0182, 0.0622, 0.0118), 0.4073, (0.0400, 0.0070, 0.0160)  # half sizes and depth; the lock's height over it, radius, front
HINGE = (0.0030, 0.0520, 0.0048)
GRILLE = (-0.5186, 0.5412, -0.2351, 0.6518), (-0.4989, 0.5628, -0.2548, 0.6307), (0.0220, 0.0282)
GRILLE_SLOTS = (-0.3750, (0.5762, 0.5932, 0.6102)), (0.0840, 0.0070, 0.0040)  # middle, and heights; half as wide, how far the ends fall, how high
SOCKET, SOCKET_HOLES = (-0.3984, -0.0631, -0.3095, 0.0004), ((-0.3745, -0.0310), (-0.3334, -0.0310))

# ================================================================ jack plates under the desks' front edge (D)
# A row is one bay: the bearing its edge stands on, metres from the axis to that edge, how far its middle lies to the left of the edge's middle, the
# height of its foot, and where its pink label lies, right and up of the two, if it has one.
JACKS = (
    (353.3, 3.7742, 1.3330, 0.8689, (0.4616, 0.0)),
    (353.3, 3.7742, -0.2155, 0.8689, None),
    (353.3, 3.7742, -1.6250, 0.8689, None),
    (173.3, 3.7746, -1.3700, 0.8685, (-0.5460, 0.0199)),
    (173.3, 3.7746, 1.4810, 0.8685, (-0.5460, 0.0199)),
    (83.3, 3.7705, -1.6120, 0.8629, None),
    (83.3, 3.7705, 1.4120, 0.8629, (-0.5460, 0.0199)),
    (263.3, 2.7353, 0.3990, 0.8561, (-0.5460, 0.0199)),
    (38.3, 4.4920, -0.2860, 0.8724, (-0.5440, 0.0199)),
    (128.3, 4.4923, 0.1138, 0.8606, (-0.5480, 0.0199)),
)
# The new plates stand before the edge and cover the holes that DN's lay in.
JACK_PLATE, JACK_THICK = (-0.2550, -0.0020, 0.0790, 0.0530), (0.0040, 0.0020)  # and how far forward, and its bevel
JACK_BLOCKS, JACK_BLOCK_THICK = ((-0.2025, 0.0115, -0.1041, 0.0337), (-0.0596, 0.0115, 0.0388, 0.0337)), 0.0065
JACK_HOLES, JACK_HOLE = (-0.0369, -0.0147, 0.0123, 0.0345), (0.0222, 0.0095, 0.0052)  # from a block's middle; height, radius of ring and hole
SMALL_PLATES, SMALL_PLATE = (-0.3264, 0.3255), (-0.0698, -0.0020, 0.0698, 0.0648)  # middles of the two beside it; each about its middle
SMALL_FIELD, SMALL_LABEL = (-0.0497, 0.0030, 0.0497, 0.0598), (-0.0223, 0.0048, 0.0226, 0.0365)
SMALL_JACKS, SMALL_SCREWS = ((-0.0290, -0.0067, 0.0187), 0.0482, 0.0102), tuple((x, z) for x in (-0.0600, 0.0600) for z in (0.0090, 0.0538))
STRAP = ((-0.0588, 0.0040), (-0.0300, 0.0165), (0.0, 0.0190), (0.0300, 0.0165), (0.0588, 0.0040)), (0.0440, 0.0615)  # right and forward; its heights
LABEL, LABEL_FACE, LABEL_SLOT = (-0.0713, -0.0010, 0.0713, 0.0440), (-0.0576, 0.0030, 0.0576, 0.0400), (-0.0490, 0.0124, -0.0040, 0.0314)
LABEL_HOLES, LABEL_KNOB = ((-0.0380, 0.0219), (-0.0150, 0.0219)), ((0.0310, 0.0219), 0.0060, 0.0260)  # the knob's middle, radius and front

# ================================================================ keyboards (D): middle in the plan, and the bearing each is read from
# How high each stands is asked of the desk under it. A box holds what one takes up: left, near the wall, right, near the person.
RADAR_KEYBOARDS = (  # the middle of the key plate
    ((1.6281, 4.4740), 171.2),
    ((3.1644, 3.5016), 212.0),
    ((3.9851, 1.8291), 256.1),
    ((4.0382, -2.2542), 260.7),
    ((2.8924, -3.8159), 311.2),
    ((1.1505, -3.9895), 352.7),
    ((-0.0694, -1.3571), 352.7),
)
TRAY_BOX = (-TRAY[1][0], TRAY[0][1], -TRAY[0][0], TRAY[1][1])  # with the ball on the right
KEY_SHEET = (512, 480)  # pixels of the picture of the radar keys, which the block of keys fills
# The fifth lies 0.04 m nearer to its reader than DN's, clear of the monitor behind it; the first and the last 0.008 and 0.012 m farther, off the
# step.
SURFACE_KEYBOARDS = (
    ((-0.5969, 4.3482), 173.3),
    ((2.8010, 3.6993), 215.7),
    ((0.4433, -1.4425), 354.0),
    ((1.5352, -3.9317), 354.0),
    ((-0.6820, -4.2940), 354.0),
    ((-3.1872, -3.9828), 39.3),
)
SURFACE_BOX, SURFACE_HIGH = (-0.1458, -0.0840, 0.1458, 0.0840), (0.0230, 0.0252)  # its sides end at the first height, its top is the second
SURFACE_BLOCK, SURFACE_ROWS, SURFACE_KEYS = (  # left and right end of the keys; far and near edge of each row; how high they stand and slope in
    (-0.1406, 0.1424),
    ((-0.0549, -0.0346), (-0.0330, -0.0125), (-0.0115, 0.0078), (0.0088, 0.0282), (0.0297, 0.0476), (0.0520, 0.0704)),
    (0.0355, 0.0020),
)
BALL_PADS = (  # each to the right of its keyboard
    ((-0.3568, 4.3192), 173.5),
    ((2.9010, 3.9064), 215.9),
    ((0.1912, -1.4309), 354.2),
    ((1.5981, -4.1529), 354.2),
    ((-0.9395, -4.3185), 354.2),
    ((-3.3491, -3.7807), 39.5),
)
PAD_BOX, PAD_HIGH = (-0.0923, -0.0608, 0.0923, 0.0608), (0.0261, 0.0283)
PAD_KEYS = (-0.0632, -0.0480, -0.0328, -0.0170), (-0.0310, -0.0150, 0.0010, 0.0170, 0.0310), (0.0068, 0.0368)  # middles; half a key, its top
PAD_GREEN = ((3, 0), (3, 1), (3, 2), (2, 0), (1, 0), (0, 4), (1, 4), (2, 4))  # which of them are green, by column and row
PAD_FIELD, PAD_BALL = ((0.0062, -0.0336, 0.0880, 0.0546), 0.0310), ((0.0485, 0.0092), 0.0190, 0.0095)  # the ball's middle, radius and height
WHITE_KEYBOARD, WHITE_BOX = ((-3.1008, -0.5379), 82.1), (-0.2437, -0.0976, 0.2437, 0.0960)
COMPUTER_KEYBOARDS = (
    ((3.9292, 0.4722), 263.3),
    ((3.9848, -0.1124), 251.8),
    ((3.9041, -1.0537), 263.3),
    ((-2.5131, 4.2162), 169.3),
    ((-0.1199, -4.3374), 353.3),
)
COMPUTER_BOX, COMPUTER_HIGH = (-0.1974, -0.0600, 0.1974, 0.0600), (0.0174, 0.0107)  # its far and its near edge
BLUE_KEYBOARD, BLUE_BOX, BLUE_HIGH = ((3.8920, -0.5910), 260.5), (-0.1857, -0.1016, 0.1857, 0.1016), (0.0410, 0.0100)
BLUE_KEYS, BLUE_FACE = (-0.1720, -0.0620, 0.1720, 0.0700), 0.0060  # where its keys lie on the white case, and how high they stand over it
MICE = (
    ((3.9127, 0.2257), 263.3),
    ((4.0178, -0.3572), 251.8),
    ((-2.2660, 4.2169), 169.3),
    ((-0.3665, -4.3229), 353.3),
    ((-2.9635, -0.1370), 68.3),
    ((3.4280, -3.3100), 304.3),
)
MOUSE, MOUSE_SIDES = ((0.0, 0.92), (0.0050, 1.0), (0.0115, 0.90), (0.0160, 0.62), (0.0177, 0.28)), 16  # height, and part of its plan
MOUSE_BOX = (-0.0248, -0.0452, 0.0248, 0.0452)
# The one with a ball lay half under the weather screen: it stands 0.072 m nearer to its reader.
BALL_MOUSE, BALL_MOUSE_BOX, BALL_MOUSE_HIGH = ((3.8700, -1.3213), 268.5), (-0.0455, -0.0872, 0.0455, 0.0872), (0.0560, 0.0270)
BALL_MOUSE_BALL, BALL_MOUSE_KEYS = ((-0.0030, -0.0300), 0.0215, 0.0190), ((-0.0360, -0.0790, -0.0200, -0.0640), (0.0200, -0.0790, 0.0360, -0.0640))
BALL_MOUSE_BAR = (-0.0240, 0.0020, 0.0240, 0.0170)
# What of a thing hangs over the lower part of a desk rests on a block: left, near the wall, right, near the person.
KEYBOARD_BLOCK, PRINTER_BLOCK = (-0.1300, -0.0790, 0.1300, 0.0260), (-0.0850, -0.1130, 0.0850, 0.0170)

# ================================================================ machines (D)
# Strip printers: middle in the plan, the bearing each looks to, and how long its chute is. The second stands 0.016 m farther than DN's from the
# screen beside it. The first one's chute is cut short before the keyboard: DN's lay across it.
PRINTERS = ((4.2830, -0.4980), 263.3, 0.150), ((-3.0880, 0.1900), 83.3, 0.255)
PRINTER_BOX, PRINTER_HIGH, PRINTER_JOINT = (-0.0930, -0.1200, 0.0930, 0.1000), 0.1982, (0.0850, 0.0880)
PRINTER_UNIT = ((-0.0750, 0.0), (-0.0750, 0.0560), (0.0400, 0.0560), (0.0400, 0.0)), (0.1000, 0.1390), (0.0200, 16.0)  # foot; how thick, its lean
PRINTER_WINDOW, PRINTER_KNOB = ((-0.0175, 0.0230), (0.0680, 0.0270)), ((0.0290, 0.0350), 0.0040, 0.0040)
PRINTER_SLOT = (-0.0450, 0.1210, 0.0750, 0.1240)
CHUTE, CHUTE_WALL = (-0.0014, 0.0547, 0.0900), 0.0360  # its left and right side and the height it starts at; how high its sides are
WINDSHEARS = ((2.5980, 4.1850, 1.1710), (198.8, 14.1)), ((2.1920, -4.3270, 1.1780), (346.7, -0.9))  # middle of the screen, its bearing, its lean
SHEAR = (-0.1879, -0.1850, 0.0789, 0.0895), (-0.1737, -0.0730, 0.0609, 0.0721), (-0.1310, 0.0, -0.0030), 0.0030  # as framed takes a screen
SHEAR_SCREEN = (-0.0564, -0.0004), (0.2288, 0.1390)
SHEAR_FLAP, SHEAR_SPEAKER = (-0.1332, -0.1840, 0.0131, -0.1008), ((0.0450, -0.1420), 0.0260)
SHEAR_POLE = (-0.2386, -0.1836), 0.0190, 0.1328  # behind the second: right and forward of its screen; radius, head
SHEAR_ARM = ((-0.2550, -0.1960, 0.0150), (-0.0300, -0.1720, 0.0700)), ((-0.1000, -0.1730, 0.0200), (-0.0500, -0.1300, 0.0600))
RACK, RACK_BOX, RACK_HIGH = ((-3.3194, -0.5331), 83.3), (-0.2220, -0.0989, 0.2220, 0.0837), 0.1536
# Its panels: picture; left, foot, right and head; how far forward; raised keys, left, foot, right, head and height, and knobs, as RANGE_KEYS.
RACK_PANELS = (
    (
        "message unit",
        (-0.2200, 0.0351, -0.0243, 0.1365),
        0.0917,
        (
            (-0.0814, 0.0987, -0.0666, 0.1130, 0.0020),
            (-0.0811, 0.0782, -0.0677, 0.0911, 0.0020),
            (-0.0570, 0.0564, -0.0435, 0.0692, 0.0020),
            (-0.0572, 0.0783, -0.0438, 0.0911, 0.0020),
            (-0.0573, 0.1004, -0.0438, 0.1132, 0.0020),
        ),
        ((-0.0990, 0.0855, 0.0068, 0.0071, PALE), (-0.0992, 0.1079, 0.0068, 0.0071, PALE)),
    ),
    ("broadcast unit", (-0.0092, 0.0008, 0.0828, 0.1357), 0.0948, (), ()),
    (
        "recorder",
        (0.0988, 0.0020, 0.2160, 0.1333),
        0.0853,
        ((0.1504, 0.0849, 0.1647, 0.0976, 0.0048), (0.1498, 0.0453, 0.1641, 0.0580, 0.0048)),
        (
            (0.1462, 0.0183, 0.0064, 0.0111, BLACK),
            (0.1783, 0.0170, 0.0079, 0.0030, PALE),
            (0.1968, 0.0170, 0.0079, 0.0030, PALE),
            (0.1277, 0.0504, 0.0040, 0.0111, WHITE),
            (0.1208, 0.0162, 0.0040, 0.0111, WHITE),
            (0.1864, 0.0519, 0.0040, 0.0111, WHITE),
            (0.1273, 0.0916, 0.0040, 0.0111, WHITE),
            (0.1861, 0.0916, 0.0040, 0.0111, WHITE),
        ),
    ),
)
TOASTER, TOASTER_BOX = ((-3.1763, 0.7580), 83.3), (-0.2360, -0.1270, 0.2360, 0.1220)
TOASTER_SIDE = ((-0.1270, 0.0), (-0.1270, 0.2416), (0.0736, 0.2416), (0.0867, 0.2278), (0.0966, 0.2100), (0.1222, 0.0100), (0.1180, 0.0))
TOASTER_FRONT = (0.1222, 0.0100), 7.3  # forward and up of the foot of its front, and the lean of that
TOASTER_DOOR, TOASTER_PANE = (-0.2170, 0.0080, 0.1370, 0.1960), (-0.1900, 0.0350, 0.1100, 0.1500)  # left, foot, right, head on its front
TOASTER_BAR = (  # its handle and the two feet of that, two corners each
    ((-0.1700, 0.0120, 0.1660), (0.0900, 0.0240, 0.1780)),
    ((-0.1600, 0.0, 0.1680), (-0.1480, 0.0130, 0.1760)),
    ((0.0680, 0.0, 0.1680), (0.0800, 0.0130, 0.1760)),
)
TOASTER_KNOBS = 0.1790, (0.0400, 0.1000, 0.1600), 0.0170, 0.0180  # right, heights, radius, how far out
COFFEE, COFFEE_BOX = ((-3.2086, 4.1367), 173.3), (-0.0546, -0.1266, 0.0546, 0.1164)
COFFEE_TURNS, COFFEE_CORNER = 20, 0.030  # sides of its round front, and the radius of its corners behind
COFFEE_TRAY = (0.0600, 0.0440, 0.0345)  # forward, radius, height
COFFEE_BUTTONS = (0.0680, 0.0280, WHITE), (0.0265, 0.0070, PALE)  # on its lid: forward, radius, paint
MICROWAVE_PLACE = (-1.3016, 0.8561, 0.4531), 263.3  # in the case behind the sixth chair
MICROWAVE_BOX, MICROWAVE_DOOR = ((-0.3802, -0.2273, 0.0), (0.3802, 0.1700, 0.4175)), (-0.3586, 0.0736, 0.2595, 0.3438)
MICROWAVE_PANE, MICROWAVE_KEYS = (-0.2776, 0.1204, 0.1661, 0.2781), (0.2634, 0.0737, 0.3586, 0.3438)
MICROWAVE_DISPLAY = (0.2787, 0.2925, 0.3523, 0.3255)
MICROWAVE_KNOB, MICROWAVE_BAR = ((0.3155, 0.2413), 0.0184, 0.0200), ((0.2020, 0.2060, 0.0200), (0.2240, 0.2260, 0.3980))
MICROWAVE_FEET = ((0.2020, 0.1690, 0.0300), (0.2240, 0.2070, 0.0600)), ((0.2020, 0.1690, 0.3580), (0.2240, 0.2070, 0.3880))
CASE, CASE_BOX, CASE_HIGH = ((-2.6446, 4.5324), 173.3), (-0.0470, -0.1570, 0.0470, 0.1550), 0.2896
CASE_FACES = (-0.0420, 0.0060, 0.0420, 0.2840), (-0.0340, 0.2100, 0.0340, 0.2640)

# ================================================================ small things (D)
CLIPBOARD, CLIPBOARD_SIZE, CLIPBOARD_THICK = ((3.9740, 0.8369), 173.3), (0.2980, 0.2110, 0.0100), 0.0036  # long, broad and the radius of its corners
CLIP_BAR = (-0.1300, 0.0, -0.0740), (-0.1130, 0.0080, 0.0750)  # two corners of what presses on the paper: right, up, and across
CLIP_LEVER, CLIP_THICK = ((-0.1220, 0.0078, 0.0560), (-0.1450, 0.0160, 0.0250), (-0.1574, 0.0225, 0.0110)), 0.0015  # right, up, half as wide
PAPERS = (  # picture, middle, wide and high, the bearing it is read from; each covers the hole that DN's left in the desk
    ("paper plan", (3.2045, -3.3788), (0.2840, 0.2080), 299.1),
    ("paper table", (3.4133, -3.0788), (0.2840, 0.1380), 304.3),
    ("paper table", (3.5380, -3.2435), (0.2840, 0.2080), 299.1),
)
PAPER_OVER, PAPER_BESIDE = 0.0010, 0.020  # metres one lies over the desk, and how far beside it the height of the desk is asked
CUP, CUP_WALL = ((1.4090, -1.3930), 0.0450, 0.1184), (0.0030, 0.0500)  # middle, radius, height; its wall, and how deep one sees into it
PENS = (  # where its foot and its head stand from the cup's middle, how high it reaches, and its paint
    ((-0.012, -0.010), (-0.026, -0.022), 0.150, "#8E4038"),
    ((0.010, -0.014), (0.006, -0.034), 0.146, "#8E4038"),
    ((0.004, 0.012), (0.012, 0.030), 0.135, "#B9A640"),
    ((0.016, 0.006), (0.032, 0.008), 0.172, "#3A3C3E"),
    ((-0.010, 0.012), (-0.022, 0.026), 0.160, "#2F4F86"),
    ((-0.018, 0.000), (-0.033, 0.002), 0.140, "#232426"),
)
PEN_R = 0.0042
TAPE, TAPE_WIDE = ((1.4790, -1.1040), 353.3), 0.0333  # the dispenser, and half its width
TAPE_SIDE = ((-0.079, 0.0), (0.079, 0.0), (0.079, 0.052), (0.050, 0.056), (0.030, 0.026), (-0.030, 0.024), (-0.050, 0.040), (-0.079, 0.036))
TAPE_ROLL = (-0.002, 0.042), (0.0254, 0.0130), 0.0095  # forward and up of its middle; radius of roll and core; half its width
STAPLER, STAPLER_FOOT = ((1.3950, -1.1970), 353.3), (-0.0190, -0.0920, 0.0190, 0.0920)
STAPLER_ARM, STAPLER_WIDE = ((-0.085, 0.020), (0.088, 0.034), (0.088, 0.052), (-0.085, 0.036)), 0.0115
WRITING_PAD, WRITING_BOX, WRITING_EDGE = ((1.7930, -1.1660), 353.3), (-0.1080, -0.1330, 0.1080, 0.1460), (-0.1080, -0.1460, 0.1080, -0.1330)
WRITING_HIGH = (0.0048, 0.0064)  # the pad, and the binding along its far edge
DESK_LAMP, LAMP_FOOT = (-2.9960, -1.3786), ((0.0, 0.059), (0.026, 0.059), (0.030, 0.055))  # its middle; height and radius of its foot
LAMP_SWITCH = (0.010, -0.020), 0.0100, 0.0570
LAMP_ARM = (  # from the middle of its foot: east, north and up
    (-0.005, 0.040, 0.024),
    (-0.011, 0.082, 0.080),
    (-0.014, 0.106, 0.150),
    (-0.013, 0.098, 0.225),
    (-0.007, 0.070, 0.272),
    (0.004, 0.020, 0.299),
    (0.014, -0.022, 0.294),
    (0.018, -0.036, 0.278),
)
LAMP_HEAD, LAMP_THICK = ((0.017, -0.032, 0.284), (0.024, -0.046, 0.262), (0.046, -0.080, 0.215)), ((0.0080, 0.0130, 0.0145), 0.0045)
SWITCHES, SWITCH_PLATE = ((-3.1600, 4.1545, 0.7038), 173.3), (0.0380, 0.0632, 0.0060)  # the wall they are on; half a plate's width and height
SWITCH_ROW = ((-0.2314, WHITE, False), (-0.1219, WHITE, False), (0.0003, CONSOLE, False), (0.1268, PALE, True), (0.2443, PALE, True))
SWITCH_KEY = (0.0052, 0.0215), (0.0030, 0.0070, 0.0150)  # half the slot of a switch; half its lever, and how far that stands out
SOAP, SOAP_WIDE = ((-3.5008, 1.9275, 0.9110), 353.3), 0.0575
SOAP_SIDE = ((0.0, 0.0), (0.0440, 0.0), (0.0600, 0.0380), (0.0627, 0.0600), (0.0627, 0.2300), (0.0520, 0.2500), (0.0, 0.2500))
SOAP_WINDOW, SOAP_LEVER = (-0.0200, 0.0720, 0.0200, 0.1020), ((-0.0440, 0.0160, -0.0170), (0.0440, 0.0480, 0.0010))
FIRE_ALARM, FIRE_BODY = ((-3.4300, 1.9275, 0.7355), 353.3), (-0.0434, 0.0, 0.0434, 0.1126)
FIRE_THICK, FIRE_BAR, FIRE_DISC = (0.0178, 0.0030), (-0.0316, 0.0719, 0.0310, 0.0870), ((0.0, 0.1000), 0.0089)
FIRE_PULL = (-0.0290, 0.0580, 0.0290, 0.0700), (-0.0060, 0.0330, 0.0060, 0.0580)
FIRE_PANEL, FIRE_PANEL_BOX, FIRE_WINDOW = ((-3.2650, 1.9275, 0.5614), 353.3), (-0.1564, 0.0, 0.1564, 0.1221), (-0.1000, 0.0330, 0.1000, 0.0900)

# ================================================================ lamps and what hangs with them (D, raised with the ceiling)
LAMPS = (  # the middle of the lens, and the way it looks
    (1.33, 4.11, 2.82, 0.15, -0.21, -0.97),
    (0.42, -0.52, 2.90, 0.33, -0.04, -0.94),
    (2.57, 4.28, 2.82, 0.01, 0.04, -1.00),
    (3.28, -4.62, 2.82, -0.26, 0.04, -0.97),
    (3.15, 3.61, 2.82, -0.27, -0.19, -0.94),
    (0.86, -1.67, 2.82, 0.06, 0.32, -0.94),
    (0.41, 0.39, 2.90, 0.21, 0.15, -0.97),
    (2.26, -4.81, 2.82, 0.02, -0.03, -1.00),
    (3.98, 3.78, 2.88, 0.04, 0.00, -1.00),
    (1.37, -4.74, 2.82, 0.06, 0.32, -0.94),
    (3.42, 3.08, 2.88, -0.24, 0.23, -0.94),
    (0.37, -1.42, 2.90, -0.03, -0.02, -1.00),
    (2.97, 2.33, 2.90, 0.04, 0.00, -1.00),
    (0.45, -4.72, 2.82, -0.14, 0.22, -0.97),
    (3.80, 2.96, 2.82, -0.05, -0.26, -0.97),
    (-0.10, -4.76, 2.82, 0.02, -0.03, -1.00),
    (2.42, 1.63, 2.90, -0.24, 0.23, -0.94),
    (-0.06, -1.65, 2.82, -0.14, 0.22, -0.97),
    (4.46, 2.32, 2.82, 0.03, 0.02, -1.00),
    (-0.99, -4.69, 2.82, 0.06, 0.32, -0.94),
    (1.89, 0.87, 2.90, -0.26, 0.00, -0.97),
    (-1.91, -4.67, 2.82, -0.14, 0.22, -0.97),
    (4.42, 1.43, 2.82, -0.33, 0.04, -0.94),
    (-3.34, -4.47, 2.82, -0.00, -0.04, -1.00),
    (1.85, 0.39, 2.90, 0.21, 0.15, -0.97),
    (-3.97, -3.84, 2.82, 0.25, 0.21, -0.94),
    (4.43, 0.51, 2.82, -0.21, -0.15, -0.97),
    (-4.66, -3.23, 2.82, 0.03, 0.26, -0.97),
    (4.50, -0.12, 2.82, 0.03, 0.02, -1.00),
    (-3.68, -1.14, 2.93, -0.22, -0.15, -0.97),
    (4.46, -1.02, 2.82, -0.33, 0.04, -0.94),
    (-3.68, -0.22, 2.93, -0.32, 0.05, -0.94),
    (1.86, -0.52, 2.90, 0.33, -0.04, -0.94),
    (-3.61, 0.67, 2.92, 0.03, 0.02, -1.00),
    (4.48, -1.93, 2.82, -0.21, -0.15, -0.97),
    (-2.84, 4.16, 2.82, -0.02, 0.03, -1.00),
    (4.58, -3.36, 2.82, 0.04, -0.00, -1.00),
    (-1.95, 4.11, 2.82, -0.05, -0.33, -0.94),
    (1.81, -1.42, 2.90, -0.03, -0.02, -1.00),
    (-1.03, 4.11, 2.82, 0.15, -0.21, -0.97),
    (1.75, -1.74, 2.82, 0.02, -0.03, -1.00),
    (-0.48, 4.16, 2.82, -0.02, 0.03, -1.00),
    (3.92, -3.96, 2.82, -0.20, 0.26, -0.94),
    (0.41, 4.11, 2.82, -0.05, -0.33, -0.94),
)
NECK_TOPS = ((2.85, 3.047), (2.89, 3.109), (2.91, 3.127), (9.00, 3.130))  # up to which height of a lens its neck ends at which: inside its track
TRACKS = (  # the ends of a track in the plan, corner by corner, and the height of its underside; the last is the one DN's lamps hang without (C)
    (((-3.126, 4.157), (1.583, 4.157)), 3.039),
    (((-2.169, -4.720), (2.549, -4.811)), 3.039),
    (((-0.316, -1.697), (2.035, -1.741)), 3.039),
    (((4.449, 2.610), (4.534, -2.188)), 3.039),
    (((0.353, 0.649), (0.381, -1.703)), 3.120),
    (((2.797, 2.086), (4.139, 4.017)), 3.101),
    (((2.359, 4.484), (4.016, 2.816)), 3.039),
    (((3.141, -4.843), (4.777, -3.154)), 3.039),
    (((-4.885, -3.102), (-3.116, -4.651)), 3.039),
    (((-3.633, -1.398), (-3.617, 0.954)), 3.120),
    (((1.800, -1.720), (1.800, 0.660), (2.790, 2.050)), 3.120),
)
TRACK_HALF, TRACK_HIGH = 0.0235, 0.0187
HANGER, HANGER_AT = 0.010, (0.2, 0.8)  # half as thick as one is, and where along a track the two stand (C)
LIGHT_PANELS = (  # middle, and half as long and as broad, along X and along Y
    (-3.0670, 1.7654, 0.8128, 0.4031),
    (2.9868, -2.4687, 0.4031, 0.8128),
    (2.9868, 0.7920, 0.4031, 0.8128),
    (0.1510, 2.0498, 0.8128, 0.4031),
)
LIGHT_PANEL_Z, LIGHT_PANEL_RIM = 3.138, 0.018  # its underside, 2 mm under the ceiling (C), and the width of its frame (D)
DISCS, DISC, DISC_SIDES = ((3.3412, -3.9711), (-0.0488, 3.6387)), ((3.141, 0.053), (3.127, 0.053), (3.119, 0.031)), 16  # height and radius

# ================================================================ pictures: where each lies in its sheet (brief)
PLACES = {  # left, top, wide, high in pixels
    "computer keys": (6, 6, 488, 148),
    "surface keys": (506, 6, 448, 258),
    "recorder": (318, 166, 176, 200),
    "message unit": (506, 276, 312, 160),
    "broadcast unit": (830, 276, 136, 200),
    "radar keys": (6, 488, *KEY_SHEET),
    "paper plan": (530, 488, 222, 148),
    "paper table": (764, 488, 96, 68),
    "visual range": (6, 166, 300, 205),
    "voice": (6, 6, 330, 253),
    "wind": (6, 271, 220, 160),
    "clock": (348, 6, 158, 37),
    "range": (348, 55, 158, 40),
    "wind shear": (348, 107, 158, 96),
    "printer": (348, 215, 158, 63),
}
SHEETS = Sheets(PLACES, on_screens=("voice", "wind", "clock", "range", "wind shear", "printer"), pictures=1024, screens=512)

# ================================================================ what is on them (brief, "Pictures" and "What the script draws")
READ = (110, 170, 175, 182, 221, 263, 318)  # the only pictures of DN's that cab_cut.py may open
PHOTO_OF = {"surface keys": 110, "recorder": 170, "broadcast unit": 175, "message unit": 182, "computer keys": 263, "visual range": 318}
WIND_PHOTO, UPSIDE_DOWN = 221, ("visual range",)  # the wind display's; which of the others is stored with its foot at the top
# Their colours keep their hue and lose what is over this chroma. What is lighter than the first of these L* is drawn together to under the second.
# Otherwise their lit keys and white plates would shine beside the paints of the room (C).
PHOTO_CHROMA, PHOTO_LIGHT = 34.0, (55.0, 78.0)
SCREEN_PICTURES = {  # pixels a side of each monitor image
    **dict.fromkeys(("radar", "surface", "info", "strips"), 1024),
    **dict.fromkeys(("taxi", "flow", "weather", "scales", "cameras", "clearance", "desk"), 512),
}
TOWER_NAME, TOWER_NAME_BOX, TOWER_NAME_HIGH = "LOS ANGELES ATCT", (0.470, 0.092, 0.752, 0.180), 29  # where draw_info has it, and how high, pixels

# The map of the radar, in parts of the picture from the left and the top, read off DN's with a ruler (D).
RADAR_COURSES = ((0.27, 0.62), (0.97, 0.27)), ((0.27, 0.67), (0.97, 0.33))
RADAR_DASH, RADAR_DOTS, RADAR_BETWEEN = (0.022, 0.012), (0.004, 0.016), (1 / 3, 2 / 3)  # a dash and a gap; the dotted lines from course to course
RADAR_CROSS, RADAR_CROSS_STEP, RADAR_LINE = 0.02, 0.05, 3.0  # length and distance of the strokes across a course; pixels a line is thick
RADAR_LINES = (
    ((0.24, 0.24), (0.20, 0.50)),
    ((0.05, 0.30), (0.20, 0.50)),
    ((0.20, 0.50), (0.27, 0.64)),
    ((0.27, 0.64), (0.35, 0.85)),
    ((0.35, 0.85), (0.44, 0.92)),
    ((0.05, 0.67), (0.27, 0.62)),
)
RADAR_RUNWAYS, RADAR_RUNWAY = ((0.252, 0.612), (0.258, 0.626), (0.262, 0.654), (0.268, 0.668)), 0.03
RADAR_RINGS, RADAR_RING = ((0.20, 0.51), (0.36, 0.89), (0.56, 0.44), (0.78, 0.92)), 0.012
RADAR_STROKES = ((0.30, 0.40), (0.45, 0.30), (0.55, 0.66), (0.62, 0.80), (0.75, 0.68), (0.88, 0.50), (0.70, 0.20), (0.12, 0.80))
RADAR_STROKE, RADAR_STROKE_TURN = 0.04, 50.0  # how long one is, and how many degrees each is turned against the one before it (C)
RADAR_TARGETS = ((510, 350), (660, 410), (720, 380), (560, 520), (300, 660), (860, 590))  # pixels

# The map of the airfield, north up: metres across, and where the tower stands in it. Beside each pair of runways runs a taxiway on both sides, so
# far from the runway's middle line, and so many cross the pair from the one to the other. Terminals: west, south, east and north end, metres (C).
FIELD_WIDE, FIELD_TOWER = 3900.0, (0.55, 0.45)
RUNWAY_PAIRS, TAXIWAY_OFF, TAXIWAYS_ACROSS = (("06L/24R", "06R/24L"), ("07L/25R", "07R/25L")), 130.0, np.linspace(0.06, 0.94, 6)
TERMINALS = (
    (-640, -190, -550, 250),
    *((-460, 100, 430, 145), (-470, -165, 480, -120)),
    *((x, 140, x + 85, 340) for x in (-440, -190, 60, 310)),
    *((x, -355, x + 85, -160) for x in (-450, -235, -20, 195, 380)),
)
FIELD_TARGETS = (  # metres east and north of the tower: on the runways, then beside the terminals
    *((-600, 803), (-60, 659), (1500, -545), (900, -847)),
    *((235, 300), (-315, -330), (560, -300), (-745, 60), (-1000, -640), (1150, -390)),
)
SURFACE_PAINTS, SURFACE_WIDE = ("#4F576D", "#2F6FA4", "#050606"), (8.0, 14.0)  # ground, taxiways and terminals, runways; how wide those are, pixels
SURFACE_FIELDS, SURFACE_TARGETS = ((0.04, 0.885, 0.34, 0.965), (0.38, 0.885, 0.68, 0.965)), 8  # two empty ones; how many targets, and pixels of one
TAXI_PAINTS, TAXI_WIDE = ("#0C0D0E", "#3A3E42", "#6A6E70"), (4.0, 7.0)
TAXI_DOTS, TAXI_DOT = ("#5C8CA0", "#A89A30"), 4

# The strip screens. The picture fills the front to its edge, so it brings its own black border: metres.
STRIPS_BORDER, STRIPS_GROUND, STRIPS_HEAD, STRIPS_PALE, STRIPS_INK = 0.010, "#5C5E60", "#1E2E5C", "#A2A4A2", "#26282A"
STRIPS_WORDS, STRIPS_COLUMNS, STRIPS_COLUMN = ("PENDING", "PROPOSED", "TAXI"), (0.015, 0.345, 0.675), 0.310  # left ends, and how wide each is
STRIPS_ROWS, STRIPS_FIELDS, STRIPS_KEYS = 18, ("#A86624", "#3C64A0"), 24

# The two traffic maps on wide screens: coast, courses with their dots, field and scales; parts of the picture (brief).
FLOW_GROUND, FLOW_COAST = "#1C2A36", ((0.05, 0.52), (0.22, 0.58), (0.40, 0.75), (0.52, 1.0))
FLOW_MEET, FLOW_FROM = (0.30, 0.50), ((0.03, 0.22), (0.14, 0.95), (0.62, 0.18), (0.63, 0.62))
FLOW_DOTS, FLOW_FIELD, FLOW_UPRIGHTS = (0.22, 0.50, 0.80), (0.69, 0.06, 0.98, 0.40), (0.76, 0.90)  # parts of each course; the field; the scales
FLOW_TICKS = ("#3C8A44", "#3C8A44", AMBER, "#3C8A44", "#8A2C24", AMBER)

# The weather map: squares of its net across and down, and where the patches lie: middle, and how far they reach, right and down (C).
WEATHER_NET, WEATHER_WAVES, WEATHER_SEED = (9, 6), (45.0, 200.0), 749
WEATHER_PATCHES, WEATHER_CORE = ((0.26, 0.04, 0.34, 0.20), (0.74, 0.02, 0.26, 0.15), (0.85, 0.80, 0.17, 0.22)), 0.42  # over the edge of a patch

# The camera's view of an empty apron: horizon, foot of the terminal, and the far ends of the five stands' lines (C).
APRON_SKY, APRON_FOOT, APRON_STANDS, APRON_SPREAD = 0.34, 0.47, (0.14, 0.32, 0.50, 0.68, 0.86), 2.7

# The wind shear's display: a runway in each line and what it says; pixels: how high, and where the two begin.
SHEAR_LINES, SHEAR_SAYS, SHEAR_HIGH, SHEAR_AT = ("24R", "24L", "25R", "25L"), "250 08", 14, (9, 66)
RANGE_LINES = ("24R 6500", "25L 6500")

# Papers (C): their white is WHITE. The plan: what it draws its runways in, how thick, and where, in parts of the sheet; its frame; its three bars.
PLAN_INK, PLAN_THICK, PLAN_ROOM, PLAN_FRAME = "#3A3C3E", 3.0, (0.09, 0.14, 0.91, 0.72), 0.03
PLAN_BARS = tuple((0.62, top, right, top + 0.035) for top, right in ((0.76, 0.93), (0.825, 0.86), (0.89, 0.90)))
TABLE_INK, TABLE_ROWS, TABLE_COLUMNS, TABLE_ROOM = "#74787B", 5, 6, (0.09, 0.14, 0.93, 0.92)

# The keys of the radar keyboard, row by row from the far one (D), and the paint of each kind with that of the bar for its word.
KEY_COLOURS = ("GGGGWWGGGG", "GGGGWWGGGG", "YYYR", "GGGGGGGGWW", "GGGGGWGGWW", "WWWWWWWBBB", "WWWWWWWBBB", "WWWWWGWBBB", "GWWWGGWWBW")
KEY_PAINTS = {
    "G": ("#3F6A49", "#8F978D"),
    "W": ("#A6A398", "#5A5C5A"),
    "B": ("#5F82A3", "#2B3A48"),
    "Y": ("#A6994F", "#4E4826"),
    "R": ("#8C3E3A", "#A89893"),
}
KEY_BAR_HIGH = 5  # pixels

# ================================================================ what tiles: metres a picture covers, across and along (brief)
TILES = {"carpet": (1.0, 1.0), "laminate": (0.5, 0.5), "ceiling": (0.61, 0.61)}
TILE_PAINTS = TilePaints(
    carpet=("#1E252B", "#2D363E", "#414B54"), laminate=GRANITE, wood=GRANITE, ceiling=CEILING_PAINT, ceiling_line="#616466"
)
# Granite is two sets of flecks, so that none runs into a worm: shortest and longest wave in pixels of 2 mm, and the share of each; and how much
# lighter and darker than its paint it gets, in sRGB: 5 L* up and down (C).
GRANITE_SIDE, GRANITE_SEED, GRANITE_FLECKS, GRANITE_DEPTH = 256, 749, (((2.0, 3.2), 0.75), ((3.2, 9.0), 0.55)), 0.05
STEEP = 0.5  # a face that looks up or down by less than this stands upright, and its granite is laid upright

PICTURED = (*TILES, "pictures")  # their colour is their picture's, so their vertex colour holds the shading alone
PAINTWORK = Paintwork(MATERIALS, ("#14191C", 0.80), tuple(MONITORS), PICTURED)
GROUP_OF = {  # the group of each kind of monitor
    "radar": "radar monitors",
    "surface": "surface screens",
    "cameras": "camera screens",
    "info": "information screens",
    "taxi": "taxi screens",
    "flow": "flow and weather screens",
    "weather": "flow and weather screens",
    "strips": "strip screens",
    "clearance": "clearance screens",
    "scales": "scales screen",
    "desk": "briefing screen",
}


# ================================================================ the runways (brief, "What the controller sees")
@dataclass(frozen=True)
class Runway:
    """The middle line of a runway as seen from the tower."""

    ends: tuple  # bearing and metres of each
    hidden: int  # points of it that the cab may hide, one every RUNWAY_STEP metres
    clear: float  # within so many metres of its second end it may hide none


RUNWAYS = {
    "06L/24R": Runway(((282.7, 2576), (10.6, 914)), 0, 0.0),
    "06R/24L": Runway(((275.9, 2898), (13.7, 708)), 32, 0.0),
    "07L/25R": Runway(((237.0, 1672), (101.7, 2249)), 10, 300.0),
    "07R/25L": Runway(((231.1, 1803), (110.5, 2055)), 0, 0.0),
}
RUNWAY_STEP = 20.0
# The threshold of 24L, metres: how wide the runway is, how far along it points are asked, how far none may be hidden; and how many may be in all.
THRESHOLD_WIDE, THRESHOLD_LONG, THRESHOLD_FREE, THRESHOLD_HIDDEN = 45.72, 60, 40, 3  # those by the voice screen on 8


def paint_of(picture, colour, alpha, group):
    """The material and the paint (hex) that stand for one of DN's."""
    if group == "sink":
        return "cab_metal", SINK
    if alpha < 1:
        return "cab_plain", CLEAR[group]
    if picture >= 0:
        found = next((m, h) for low, high, m, h in PICTURES if low <= picture <= high)
        return found
    stored = to_hex(textures.to_srgb(colour))
    if group == "chairs" and stored in FOOT_RING:
        return "cab_metal", METAL
    return "cab_plain", PLAIN_OF.get((group, stored)) or PLAIN.get(stored) or held(colour, CHROMA_MOST, (LIGHT_LEAST, LIGHT_MOST))


# ================================================================ DN's parts and what closes his room
def build_room(cut):
    """What is no thing of its own: both carpets, desks, counter, fronts, the stair with its walls, its floor, and what closes the counter."""
    corners, looks = cut.part("room")
    level = np.char.startswith(looks, "carpet") & (np.ptp(corners[..., 2], axis=1) < 0.002)
    looks = np.where((looks == plain(WHITE)) & (corners.mean(1)[:, 0] < STAIR_WHITE), plain(STAIR), looks)
    wide = half_widths(FRAME, corners.reshape(-1, 3)).max(1).reshape(-1, 3)
    looks = np.where((looks == plain(WHITE)) & ((wide.min(1) > BACKS) | (wide.max(1) < INSIDES)), plain(CONSOLE), looks)
    ends = (corners[..., 2].min(1) > EDGES[0]) & (corners[..., 2].max(1) < EDGES[1]) & (wide.max(1) < EDGES_WITHIN)
    looks = np.where((looks == plain(WHITE)) & ends, plain(CONSOLE), looks)
    made = [finish(*on_grid(corners[~level], looks[~level]))]
    heights = corners[level][:, 0, 2].round(2)
    made += [build_carpet(corners[level][heights == z], CARPET) for z in np.unique(heights)]
    return join([*made, *stair_floor(), *plates_round(SINK_HOLE, SINK_Z, SINK_UNDER, SINK_BEYOND, ("laminate", GRANITE))])


def stair_floor():
    """The floor that closes the stair, and the rim that rises from it to the lining on every side."""
    level, edge = outline(FRAME, STAIR_FLOOR), outline(FRAME, STAIR_RIM)
    ends = [STAIR_SIDE - 1, STAIR_SIDE]  # a corner lies between its side and the next
    level[ends] = outline(FRAME, (STAIR_WALL, *STAIR_FLOOR[1:]))[ends]
    rim = [[level[i - 1], level[i], edge[i], edge[i - 1]] for i in range(len(SIDES))]
    return [flat(face, "cab_plain", STAIR_DARK, (0, 0, 1)) for face in (level, *rim)]


def on_grid(corners, looks):
    """The same surfaces, each flat one put together again from DN's many slivers and then cut along a square grid, for the shading.

    The planes of the grid run through the whole room, so both faces at an edge are cut alike.
    """
    names = sorted(set(looks))
    points, faces, look = weld(corners, np.array([names.index(x) for x in looks]))
    sheet = bmesh.new()
    made = [sheet.verts.new(p) for p in points.tolist()]
    for f, kind in zip(faces.tolist(), look, strict=True):
        sheet.faces.new([made[i] for i in f]).material_index = int(kind)
    sheet.normal_update()
    bmesh.ops.dissolve_limit(sheet, angle_limit=FLAT, verts=sheet.verts, edges=sheet.edges, delimit={"MATERIAL"})
    for normal in np.eye(3).tolist():
        for step in range(-GRID_STEPS, GRID_STEPS + 1):
            every = [*sheet.verts, *sheet.edges, *sheet.faces]
            bmesh.ops.bisect_plane(sheet, geom=every, dist=GRAIN, plane_co=[step * GRID * n for n in normal], plane_no=normal)
    bmesh.ops.triangulate(sheet, faces=sheet.faces)
    found = np.array([[tuple(v.co) for v in f.verts] for f in sheet.faces])
    kinds = np.array(names)[[f.material_index for f in sheet.faces]]
    sheet.free()
    return found, kinds


def shell_corners(corners, looks):
    """Which faces of the chair are the lower corners of its back's shell: they lie so low that build_chairs would take them for the seat."""
    return np.char.startswith(looks, plain(SHELL)) & (corners[..., 2].max(1) < SEAT_TOP)


class WithoutCorners:
    """The cut as build_chairs reads it, without the shell's lower corners: rounded with the seat they would come apart from the shell."""

    def __init__(self, cut):
        self.cut = cut

    def part(self, name, member, whole):
        corners, looks = self.cut.part(name, member, whole=whole)
        kept = ~shell_corners(corners, looks)
        return corners[kept], looks[kept]


def build_all_chairs(cut):
    """The six chairs, all copies of one, the collars at the feet of their posts, and the lower corners of their backs."""
    places = [(x, y, CHAIR.faces - faces, floor) for x, y, floor, faces in CHAIRS]
    corners, looks = cut.part("chairs", MASTER, whole=True)
    low = shell_corners(corners, looks)
    low = finish(corners[low], looks[low])
    backs = [low.turned(turned, CHAIR.middle, (x, y, floor)) for x, y, turned, floor in places]
    return join([build_chairs(FRAME, WithoutCorners(cut), CHAIR, places), chair_collars(places, HOUSING), *backs])


def build_lining(left_out):
    """The upright wall under the sill, from the stair's floor up. left_out is the bearing of a side to leave out, or None."""
    rings, made = np.array([outline(FRAME, (*LINING, z)) for z in LINING_ROWS]), []
    for k, side in enumerate(SIDES):
        if side == left_out:
            continue
        start, end = rings[:, k - 1], rings[:, k]  # a corner lies between its side and the next
        count = max(1, round(np.linalg.norm(end[0] - start[0]) / SILL_PIECE))
        for one, two in pairwise(start + (end - start) * i / count for i in range(count + 1)):
            for low in range(len(LINING_ROWS) - 1):
                made.append(flat([one[low], two[low], two[low + 1], one[low + 1]], "cab_plain", CONSOLE, -ray(FRAME, side, 0)))
    return join(made)


# ================================================================ pictures
def draw_images(photos):
    """Every image of the cab by its name. photos holds the pictures that cab_cut.py kept, by their number."""
    small = draw_screens(photos[str(WIND_PHOTO)], SHEETS.screens, PLACES, "")
    draw_visual_range(small, PLACES["range"], *RANGE_LINES)
    draw_wind_shear(small, PLACES["wind shear"])
    kinds = {"radar": draw_radar_screen, "surface": draw_surface, "taxi": draw_taxi, "info": draw_information, "strips": draw_strips}
    kinds |= {"flow": draw_traffic, "weather": draw_weather, "scales": draw_flow, "cameras": draw_cameras}
    kinds |= {"clearance": draw_clearance, "desk": draw_desk}
    screens = {name: kinds[name](size) for name, size in SCREEN_PICTURES.items()} | {"screens": small}
    tiles = draw_tiles(TILE_PAINTS, TILES) | {"laminate": draw_granite()}
    drawn = {name: made.pixels for name, made in screens.items()} | {name: tiles[name] for name in TILES}
    found = {name: calmed(photos[str(number)] / 255) for name, number in PHOTO_OF.items()}
    found |= {name: found[name][::-1] for name in UPSIDE_DOWN}
    papers = {"radar keys": draw_radar_keys, "paper plan": draw_plan, "paper table": draw_table}
    found |= {name: draw(*PLACES[name][2:]).pixels for name, draw in papers.items()}
    return draw_all(drawn, {"pictures": draw_pictures(found, SHEETS).pixels})


def calmed(pixels):
    """A photo in the same hues, its chroma held under PHOTO_CHROMA and its light parts drawn together under PHOTO_LIGHT."""
    to_xyz, white = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]]), np.array([0.9505, 1.0, 1.089])
    x = textures.to_linear(pixels) @ to_xyz.T / white
    f = np.where(x > 0.008856, np.cbrt(x), 7.787 * x + 16 / 116)
    level, a, b = 116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])
    start, most = PHOTO_LIGHT
    level = np.where(level > start, start + (level - start) * (most - start) / (100 - start), level)
    less = np.minimum(1.0, PHOTO_CHROMA / np.maximum(np.hypot(a, b), 1e-9))
    y = (level + 16) / 116
    g = np.stack([y + a * less / 500, y, y - b * less / 200], -1)
    linear = np.where(g > 0.2069, g**3, (g - 16 / 116) / 7.787) * white @ np.linalg.inv(to_xyz).T
    return np.clip(textures.to_srgb(linear), 0, 1)


def shape_of(kind):
    """How many times as wide as high the screens of a kind are. Their pictures are square, so what is round there is an oval here."""
    wide, high = next(size for name, (_, size, _) in MONITORS.items() if kind_of(name) == kind)
    return wide / high


def spot(made, middle, across, shape, paint):
    """A square dot as it shows on a screen, which is so many times as wide as high; across is in pixels, middle too."""
    (x, y), wide, high = middle, across / math.sqrt(shape) / 2, across * math.sqrt(shape) / 2
    made.box((x - wide, y - high, x + wide, y + high), paint)


def draw_radar_screen(size):
    """The approach radar: DN's map from its lines, with targets that have no callsign."""
    return draw_radar(draw_radar_map(size), size, RADAR_TARGETS)


def draw_radar_map(size):
    """How much of each pixel the lines of the radar map cover, 0 to 255."""
    made, shape, bright = Sheet(size, size, "#000000"), shape_of("radar"), "#FFFFFF"
    for k, middle in enumerate(RADAR_STROKES):
        turn = math.radians(k * RADAR_STROKE_TURN)
        half = RADAR_STROKE / 2 * np.array([math.cos(turn), math.sin(turn)])
        made.line(np.array([middle - half, middle + half]) * size, RADAR_LINE, "#808080")
    one, two = np.array(RADAR_COURSES)
    lines = [np.array(line) for line in RADAR_LINES]
    for start, end in (one, two):
        lines += dashes(start, end, *RADAR_DASH) + crosses(start, end, shape)
    for part in RADAR_BETWEEN:
        lines += dashes(*(one + part * (two - one)), *RADAR_DOTS)
    half = RADAR_RUNWAY / 2 * normalised(one[1] - one[0])
    lines += [np.array([middle - half, middle + half]) for middle in RADAR_RUNWAYS]
    turns = np.linspace(0, 2 * np.pi, 17)
    lines += [np.array(middle) + RADAR_RING * np.column_stack([np.cos(turns) / shape, np.sin(turns)]) for middle in RADAR_RINGS]
    for line in lines:
        made.line(line * size, RADAR_LINE, bright)
    return made.pixels[..., 0] * 255


def dashes(start, end, dash, gap):
    """The pieces of a dashed line, each two points."""
    long = np.linalg.norm(end - start)
    way = (end - start) / long
    return [np.array([start + s * way, start + min(s + dash, long) * way]) for s in np.arange(0, long, dash + gap)]


def crosses(start, end, shape):
    """Short strokes square to a course as the screen shows it, which is shape times as wide as high."""
    long = np.linalg.norm(end - start)
    way = (end - start) / long
    half = np.array([-way[1] / shape, way[0] * shape]) * RADAR_CROSS / 2 / math.hypot(way[1], way[0] * shape)
    middles = [start + s * way for s in np.arange(RADAR_CROSS_STEP, long, RADAR_CROSS_STEP)]
    return [np.array([middle - half, middle + half]) for middle in middles]


def runway_ends(name):
    """Both ends of a runway in metres east and north of the tower."""
    return np.array([[far * math.sin(math.radians(b)), far * math.cos(math.radians(b))] for b, far in RUNWAYS[name].ends])


def draw_field(made, at, paints, wide):
    """The airfield as a map: taxiways and terminals in one paint, the runways over them. at turns metres into pixels, wide is that of both lines."""
    (taxiways, runways), (narrow, broad) = paints, wide
    for pair in RUNWAY_PAIRS:
        one, two = (runway_ends(name) for name in pair)
        way = normalised(one[1] - one[0])
        out = np.array([-way[1], way[0]]) * TAXIWAY_OFF
        out *= math.copysign(1.0, out @ (one.mean(0) - two.mean(0)))
        sides = one + out, two - out
        lines = [*sides, *([sides[0][0] * (1 - p) + sides[0][1] * p, sides[1][0] * (1 - p) + sides[1][1] * p] for p in TAXIWAYS_ACROSS)]
        for line in lines:
            made.line([at(*point) for point in line], narrow, taxiways)
        for ends in (one, two):
            made.line([at(*point) for point in ends], broad, runways)
    for west, south, east, north in TERMINALS:
        made.box((*at(west, north), *at(east, south)), taxiways)


def field_on(kind, size):
    """The function that turns metres east and north of the tower into pixels of a picture for the screens of a kind."""
    (left, top), shape = FIELD_TOWER, shape_of(kind)
    return lambda east, north: ((left + east / FIELD_WIDE) * size, (top - north * shape / FIELD_WIDE) * size)


def draw_surface(size):
    """The surface radar: the airfield, two empty fields at its foot, and targets without a name."""
    (ground, *paints), at = SURFACE_PAINTS, field_on("surface", size)
    made = Sheet(size, size, ground)
    draw_field(made, at, paints, SURFACE_WIDE)
    for corners in SURFACE_FIELDS:
        made.ring([c * size for c in corners], 2.0, LIGHTEST)
    for target in FIELD_TARGETS[:SURFACE_TARGETS]:
        spot(made, at(*target), SURFACE_TARGETS, shape_of("surface"), LIGHTEST)
    return made


def draw_taxi(size):
    """The taxi map: the same field in greys with coloured dots."""
    (ground, *paints), at = TAXI_PAINTS, field_on("taxi", size)
    made = Sheet(size, size, ground)
    draw_field(made, at, paints, TAXI_WIDE)
    for k, target in enumerate(FIELD_TARGETS):
        spot(made, at(*target), TAXI_DOT, shape_of("taxi"), TAXI_DOTS[k % 2])
    return made


def draw_information(size):
    """The shared information screen, with a tower's name too long for it, which is drawn over it narrowed to fit."""
    made, corners = draw_info(size, " "), [c * size for c in TOWER_NAME_BOX]
    high, narrow = fitted((corners[2] - corners[0], corners[3] - corners[1]), TOWER_NAME_HIGH, TOWER_NAME, 0.74)
    made.middle(corners, high, TOWER_NAME, AMBER, narrow)
    return made


def draw_strips(size):
    """The strip screen: a head band, three columns, the middle one full of strips without a word, and a row of keys."""
    made, (wide, high) = Sheet(size, size, SCREEN), next(row[1] for name, row in MONITORS.items() if kind_of(name) == "strips")
    left, top = STRIPS_BORDER / wide * size, STRIPS_BORDER / high * size
    at = made.part(left, top, size - 2 * left, size - 2 * top)
    box = lambda x0, y0, x1, y1, paint: made.box((*at(x0, y0), *at(x1, y1)), paint)
    box(0, 0, 1, 1, STRIPS_GROUND)
    box(0, 0, 1, 0.05, STRIPS_HEAD)
    for x, word in zip(STRIPS_COLUMNS, STRIPS_WORDS, strict=True):
        box(x, 0.068, x + STRIPS_COLUMN, 0.112, STRIPS_PALE)
        made.middle((*at(x, 0.068), *at(x + STRIPS_COLUMN, 0.112)), 24, word, STRIPS_INK, 0.74)
        made.ring((*at(x, 0.068), *at(x + STRIPS_COLUMN, 0.905)), 1.5, GREY_BAR)
    x, step = STRIPS_COLUMNS[1], (0.900 - 0.118) / STRIPS_ROWS
    for row in range(STRIPS_ROWS):
        y = 0.118 + row * step
        box(x + 0.005, y, x + STRIPS_COLUMN - 0.005, y + 0.88 * step, STRIPS_PALE)
        box(x + 0.015, y + 0.32 * step, x + 0.110 + 0.022 * ((row * 5) % 4), y + 0.58 * step, GREY_BAR)
        box(x + 0.245, y + 0.14 * step, x + 0.295, y + 0.74 * step, STRIPS_FIELDS[(row * 5 // 3) % 2])
    for k in range(STRIPS_KEYS):
        box(0.015 + k * 0.0405, 0.925, 0.015 + k * 0.0405 + 0.035, 0.980, STRIPS_PALE)
    return made


def draw_traffic(size):
    """The traffic map: a coast, four courses that meet, with dots on them, an empty field and two upright scales."""
    made, shape = Sheet(size, size, FLOW_GROUND), shape_of("flow")
    at = made.part(0, 0, size, size)
    made.line([at(*p) for p in FLOW_COAST], 1.6, "#8F9498")
    meet = np.array(FLOW_MEET)
    for start in np.array(FLOW_FROM):
        made.line([at(*start), at(*meet)], 1.0, "#5A7486")
        for part in FLOW_DOTS:
            spot(made, at(*(start + part * (meet - start))), 4, shape, "#4C9A54")
    made.ring((*at(*FLOW_FIELD[:2]), *at(*FLOW_FIELD[2:])), 1.0, "#6A7680")
    for k, x in enumerate(FLOW_UPRIGHTS):
        made.line([at(x, 0.48), at(x, 0.95)], 1.0, "#8F9498")
        for i, y in enumerate(np.linspace(0.49, 0.94, 14)):
            right, paint = x + 0.026 + 0.012 * ((i * 3 + k) % 3), FLOW_TICKS[(i * 2 + k * 3) % len(FLOW_TICKS)]
            made.box((*at(x + 0.008, y - 0.007), *at(right, y + 0.007)), paint)
    return made


def draw_weather(size):
    """The weather map: a net of thin lines and patches of rain with cores, over no country."""
    made, (across, down) = Sheet(size, size, "#0A0C10"), WEATHER_NET
    for k in range(1, across):
        made.line([(k / across * size, 0), (k / across * size, size)], 1.0, "#4A5256")
    for k in range(1, down):
        made.line([(0, k / down * size), (size, k / down * size)], 1.2, "#4A5256")
    y, x = (np.mgrid[:size, :size] + 0.5) / size
    near = [np.exp(-(((x - left) / wide) ** 2) - ((y - top) / high) ** 2) for left, top, wide, high in WEATHER_PATCHES]
    wide = round(size * shape_of("weather"))  # drawn as wide as the screen shows it and then drawn together, or the patches would be stretched
    cloud = waves((size, wide), WEATHER_SEED, WEATHER_WAVES, None)[:, np.arange(size) * wide // size]
    rain = np.max(near, axis=0) * (1.0 + 0.32 * cloud) - 0.55
    made.pixels[rain > 0] = textures.rgb("#2C7A34")
    made.pixels[rain > WEATHER_CORE] = textures.rgb(AMBER)
    return made


def draw_cameras(size):
    """A camera's grey view of an empty apron: sky, a long low terminal, and five stands with nothing on them."""
    made, rows = Sheet(size, size, "#565B5E"), (np.arange(size) + 0.5) / size
    shades = np.interp(rows, (0.0, APRON_SKY, APRON_SKY + 1e-6, 1.0), (0.41, 0.48, 0.36, 0.29))
    made.pixels[:] = shades[:, None, None] * np.array([0.965, 1.0, 1.01])
    at = made.part(0, 0, size, size)
    made.box((*at(0, 0.300), *at(1, APRON_FOOT)), "#4E5356")
    made.box((*at(0, 0.300), *at(1, 0.314)), "#666B6D")
    made.box((*at(0, 0.350), *at(1, 0.392)), "#33383C")
    for x in np.arange(0.02, 1.0, 0.06):
        made.box((*at(x, 0.350), *at(x + 0.010, 0.392)), "#4E5356")
    made.box((*at(0, 0.430), *at(1, APRON_FOOT)), "#3A3F43")
    near = lambda x: 0.5 + (x - 0.5) * APRON_SPREAD
    for x in APRON_STANDS:
        made.line([at(x, 0.505), at(near(x), 1.0)], 2.2, "#7A7F80")
        made.line([at(x - 0.022, 0.520), at(x + 0.022, 0.520)], 2.0, "#7A7F80")
        made.line([at(x + 0.09, 0.490), at(near(x + 0.09), 1.0)], 1.6, "#3E4346")
    made.line([at(0, 0.488), at(1, 0.488)], 1.6, "#6A6F71")
    return made


def draw_wind_shear(sheet, place):
    """The red lines of the wind shear's display in its place on a sheet: left, top, width and height in pixels."""
    left, top, wide, high = place
    sheet.box((left - 3, top - 3, left + wide + 3, top + high + 3), DIGIT_GROUND)
    step = high / len(SHEAR_LINES)
    for k, runway in enumerate(SHEAR_LINES):
        for x, words in zip(SHEAR_AT, (runway, SHEAR_SAYS), strict=True):
            sheet.text((left + x, top + (k + 0.5) * step - SHEAR_HIGH / 2), SHEAR_HIGH, words, DIGIT_RED)


def draw_plan(wide, high):
    """A sheet with the four runways, north up, a frame and three grey bars. Nothing on it can be read."""
    made, inset = Sheet(wide, high, WHITE), PLAN_FRAME * wide
    made.ring((inset, inset, wide - inset, high - inset), 1.2, TABLE_INK)
    ends = np.array([runway_ends(name) for name in RUNWAYS]) * (1, -1)
    low, high_ = ends.min((0, 1)), ends.max((0, 1))
    room = np.array(PLAN_ROOM).reshape(2, 2) * (wide, high)
    scale = ((room[1] - room[0]) / (high_ - low)).min()
    for runway in room.mean(0) + (ends - (low + high_) / 2) * scale:
        made.line(runway, PLAN_THICK, PLAN_INK)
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


def key_rows():
    """Top and foot of each row of the radar keys in their picture, which the block of keys fills, in pixels."""
    top, foot = KEY_ROWS[0][0], KEY_ROWS[-1][1]
    return tuple(tuple((edge - top) / (foot - top) * KEY_SHEET[1] for edge in row) for row in KEY_ROWS)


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


def draw_granite():
    """The desks' granite, one tile that wraps both ways."""
    side = GRANITE_SIDE
    grain = sum(share * waves((side, side), GRANITE_SEED + k, band, None) for k, (band, share) in enumerate(GRANITE_FLECKS))
    return np.clip(textures.rgb(GRANITE) + GRANITE_DEPTH * np.clip(grain / 2, -1, 1)[..., None], 0, 1)


def covered(soup):
    """The same triangles with their places in the tiling pictures. The granite of an upright face is laid upright, whichever way that looks."""
    made = laid(soup, {name: size for name, size in TILES.items() if name != "laminate"})
    mine = made.material == "laminate"
    if not mine.any():
        return made
    corners = made.corners[mine]
    face = normalised(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]))
    way = np.where(np.abs(face[:, 2:]) > STEEP, [[0.0, 1.0, 0.0]], [[0.0, 0.0, 1.0]])
    along_ = normalised(way - (way * face).sum(1, keepdims=True) * face)
    made.uv[mine] = np.stack([np.einsum("nij,nj->ni", corners, w) for w in (np.cross(along_, face), along_)], 2) / TILES["laminate"]
    return made


# ================================================================ what the screens stand on
class Desks:
    """The heights of the desks, read off the corners of the finished room."""

    def __init__(self, corners):
        self.corners, self.tree = corners, tree_of(corners)

    def heights(self, spots):
        """The heights of the desks under some places, those left out that have none under them."""
        met = [self.tree.ray_cast((x, y, DESK_FROM), (0, 0, -1))[0] for x, y, *_ in spots]
        found = [point[2] for point in met if point is not None and point[2] > DESK_LEAST]
        if not found:
            raise ValueError(f"no desk under {np.round(spots[0], 2).tolist()}: move the thing, or look at DESK_FROM")
        return found

    def under(self, spots):
        """The lowest desk under some places, on which a foot that spans the step between two of them stands."""
        return min(self.heights(spots))


def bearing_of(place):
    """The bearing a thing looks to."""
    out = place.ways[1]
    return AXIS - math.degrees(math.atan2(out[1], out[0]))


def kind_of(name):
    return name.split("_")[2]


def stand_under(place, stand, desks):
    """The neck and the plate that hold a screen in its place, upright whichever way it leans."""
    x, y, top = place.world((0.0, *stand.into))
    foot, (wide, deep), (across, along_it, ahead) = facing(FRAME, (x, y, 0.0), bearing_of(place)), stand.neck, stand.plate
    low = desks.under([foot.world((i * across, ahead + j * along_it, 0.0)) for i in (-1, 0, 1) for j in (-1, 0, 1)])
    made, look = Parts(), plain(stand.paint)
    made.box((-wide, -deep, low), (wide, deep, top), look, ends=(False, True))
    if -stand.into[0] > ARM_FROM:
        made.box((-wide, 0.0, top - ARM_HIGH), (wide, -stand.into[0] - ARM_ENDS, top - PLATE_LESS), look)
    ring = lambda less, z: [(i * (across - less), ahead + j * (along_it - less), low + z) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    made.loft([ring(0.0, 0.0), ring(0.0, PLATE_HIGH / 2), ring(PLATE_LESS, PLATE_HIGH)], look, (False, True))
    return made.soup().placed(foot)


def wedge_under(name, desks):
    """The block under the raised half of a strip screen: its head follows the screen's back."""
    place = monitor_place(FRAME, MONITORS, name)
    foot = facing(FRAME, (*place.point[:2], 0.0), bearing_of(place))
    (near, near_z), (far, far_z) = (foot.own(place.world((0.0, WEDGE_INTO, up)))[1:] for up in WEDGES[name])
    low = desks.under([foot.world((side * WEDGE_WIDE, y, 0.0)) for side in (-1, 0, 1) for y in (near, far)])
    outline_ = ((near, low), (near, near_z), (far, far_z), (far, low))
    made = Parts()
    made.loft([[(x, y, z) for y, z in outline_] for x in (-WEDGE_WIDE, WEDGE_WIDE)], plain(CONSOLE))
    return made.soup().placed(foot)


# ================================================================ shapes on the face of a device
def knob(made, spot, radius, high, paint):
    """A round knob that stands before the face of a panel. spot is right and up of its middle."""
    x, z = spot
    made.lathe((x, 0.0, z), ((-0.001, radius), (high, 0.85 * radius)), KNOB_SIDES, plain(paint))


def disc(made, spot, radius, before, paint, *, sides=8):
    """A flat round spot on a face."""
    x, z = spot
    turns = 2 * np.pi * (np.arange(sides) + 0.5) / sides
    made.face([(x + radius * math.cos(t), before, z + radius * math.sin(t)) for t in turns], plain(paint), (0, 1, 0))


def sheet_of(made, box, before, paint, *, way=1):
    """A flat rectangle that looks forward, or back with way -1; box holds its left, foot, right and head."""
    x0, z0, x1, z1 = box
    made.face([(x0, before, z0), (x1, before, z0), (x1, before, z1), (x0, before, z1)], plain(paint), (0, way, 0))


def border(made, outer, inner, before, paint, *, way=1):
    """A flat frame between two rectangles that looks forward, or back with way -1."""
    corners = lambda box: ((box[0], before, box[1]), (box[2], before, box[1]), (box[2], before, box[3]), (box[0], before, box[3]))
    one, two = corners(outer), corners(inner)
    for i in range(4):
        j = (i + 1) % 4
        made.face([one[i], one[j], two[j], two[i]], plain(paint), (0, way, 0))


def small_keys(made, spots, half, before, paint):
    """Low square keys on a face: right and up of the middle of each, and how far forward they reach."""
    ring = lambda x, z, y, h: [(x - h, y, z - h), (x + h, y, z - h), (x + h, y, z + h), (x - h, y, z + h)]
    for x, z in spots:
        made.loft([ring(x, z, 0.0, half), ring(x, z, before, 0.8 * half)], plain(paint), (False, True))


def screen_in(place, kind, spot, size):
    """A small screen before the face of a thing: its picture, right and up of the thing's middle, wide and high."""
    looks = bearing_of(place), math.degrees(math.asin(place.ways[1][2]))
    return small_screen(FRAME, (kind, place.world((spot[0], 0.0, spot[1])), size, looks), (), SHEETS, WHITE)


# ================================================================ the monitors' housings
def flat_housing(name):
    """The housing of a flat monitor in its own axes: a frame round the picture, and behind it a flat back with a shallow box that has slits."""
    kind, (wide, high) = kind_of(name), MONITORS[name][1]
    shape = HOUSINGS[kind]
    outer, (back, front), hump = SMALLER.get(name, shape.outer), shape.depths, shape.hump
    x, z = wide / 2 + GAP, high / 2 + GAP
    made = Parts(shape.paint)
    framed(made, (outer, (-x, -z, x, z), (back, front, 0.0), BEZEL), SCREEN)
    border(made, outer, hump, back, shape.paint, way=-1)
    left, foot, right, head = hump
    corners = ((left, foot, 1, 1), (right, foot, -1, 1), (right, head, -1, -1), (left, head, 1, -1))
    ring = lambda y, less: [(x + a * less, y, z + b * less) for x, z, a, b in corners]
    made.loft([ring(back, 0.0), ring(shape.hump_back + 0.004, 0.0), ring(shape.hump_back, 0.004)], plain(shape.paint), (False, True))
    middle, half, reach = (hump[1] + hump[3]) / 2, (hump[3] - hump[1]) / 2, VENT_WIDE * hump[2]
    for part in VENTS:
        up = middle + part * half
        sheet_of(made, (-reach, up - VENT_HIGH / 2, reach, up + VENT_HIGH / 2), shape.hump_back - 0.0008, DIAL, way=-1)
    if kind in FACE_PARTS:
        FACE_PARTS[kind](made, front)
    return made.soup()


def radar_front(made, front):
    """The dark strip with five keys under the picture of a radar."""
    box, across, half = RADAR_KEYS
    sheet_of(made, box, front + 0.0008, BLACK)
    keys = Parts()
    small_keys(keys, [(x, (box[1] + box[3]) / 2) for x in across], half, 0.0022, HOUSING)
    lifted(made, keys, front)


def info_front(made, front):
    """The dark strip with its keys beside the picture of an information screen."""
    box, ups, half = INFO_STRIP
    sheet_of(made, box, front + 0.0008, BLACK)
    keys = Parts()
    small_keys(keys, [((box[0] + box[2]) / 2, z) for z in ups], half, 0.0025, HOUSING)
    lifted(made, keys, front)


def lifted(made, more, forward):
    """Adds shapes to others, so far forward."""
    made.corners += [[p + (0.0, forward, 0.0) for p in corner] for corner in more.corners]
    made.look += more.look
    made.uv += more.uv


FACE_PARTS = {"radar": radar_front, "info": info_front}


def strip_housing():
    """The housing of a strip screen in its own axes: a flat box, the pale strip under the picture, and a box behind."""
    made, look = Parts(), plain(PALE)
    (x0, back, z0), (x1, front, z1) = STRIP_BODY
    made.loft([[(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)] for y in (back, front)], look, (True, False))
    sheet_of(made, (x0, z0, x1, STRIP_SILL), front, PALE)
    sheet_of(made, (x0, STRIP_SILL, x1, z1), front, SCREEN)
    low, high = STRIP_BACK
    made.box(low, high, plain(DARK))
    for box in STRIP_WINDOWS:
        sheet_of(made, box, front + 0.0008, BLACK)
    x, z, *more = STRIP_KNOB
    knob(made, (x, z), *more, CONSOLE)
    return made.soup()


def build_flat_monitor(name, desks):
    """A monitor's housing with what it stands on."""
    place, kind = monitor_place(FRAME, MONITORS, name), kind_of(name)
    if kind == "strips":
        return join([strip_housing().placed(place), wedge_under(name, desks)])
    return join([flat_housing(name).placed(place), stand_under(place, STANDS.get(name) or STANDS[kind], desks)])


def build_office_monitor(name, desks):
    """One of the two office monitors: on the shared foot, whose neck ends on the desk, or on a post."""
    place, (outer, inner) = monitor_place(FRAME, MONITORS, name), OFFICE[name]
    neck = place.point[2] - desks.under([place.world((0.0, HUMP_BACK, 0.0))])
    made = build_office_monitors(FRAME, {name: MONITORS[name]}, (), OfficeShape(outer, inner, neck), DEVICE_PAINTS)
    if name != ON_A_POST:
        return made
    return join([made.only(made.paint != OFFICE_FOOT), stand_under(place, STANDS[kind_of(name)], desks)])


# ================================================================ the small screens
def voice_box():
    """The housing of a voice screen: a pale box, closed behind, a dark plate round the picture, and two columns of slots on each side."""
    made, (x0, z0, x1, z1), (back, front) = Parts(CONSOLE), VOICE_OUTER, VOICE_DEPTHS
    ring = lambda y, less: [(x0 + less, y, z0 + less), (x1 - less, y, z0 + less), (x1 - less, y, z1 - less), (x0 + less, y, z1 - less)]
    made.loft([ring(back, 0.0), ring(front - BEZEL, 0.0), ring(front, BEZEL)], plain(WHITE), (True, False))
    border(made, (x0 + BEZEL, z0 + BEZEL, x1 - BEZEL, z1 - BEZEL), VOICE_PLATE, front, WHITE)
    framed(made, (VOICE_PLATE, VOICE_HOLE, (front, front + VOICE_PLATE_OVER, 0.0), VOICE_PLATE_OVER / 2), SCREEN)
    for spot in VOICE_SCREWS:
        disc(made, spot, VOICE_SCREW, front + VOICE_PLATE_OVER + 0.0008, PALE)
    forward, ups, (deep, high) = VOICE_SLOTS
    for x, way in ((x0 - 0.0008, -1), (x1 + 0.0008, 1)):
        for y, z in ((y, z) for y in forward for z in ups):
            made.face([(x, y + a * deep / 2, z + b * high / 2) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], plain(DIAL), (way, 0, 0))
    return made.soup()


def voice_places():
    return [facing(FRAME, middle, *looks) for middle, looks in VOICES]


def build_voice_screens(desks):
    one = voice_box()
    for k, place in enumerate(voice_places()):
        yield one.placed(place)
        yield screen_in(place, "voice", (0.0, 0.0), VOICE_SIZE)
        if k == ON_THE_RACK:
            x, y, top = place.world((0.0, STANDS["voice"].into[0], VOICE_OUTER[1] / 2))
            yield block_under(FRAME, ((x, y), RACK_BLOCK, (RACK_TOP, top)), bearing_of(place), HOUSING)
        else:
            yield stand_under(place, STANDS[VOICE_STANDS.get(k, "voice")], desks)


def build_wind_displays(desks):
    """The two wind displays, each on a short post."""
    made, knobs = Parts(DARK), Parts()
    framed(made, WIND, SCREEN)
    sheet_of(made, WIND[0], WIND[2][0], DARK, way=-1)
    made.box(*WIND_BACK, plain(DARK), ends=(True, True))
    for x, z, *more in WIND_KNOBS:
        knob(knobs, (x, z), *more, BLACK)
    lifted(made, knobs, WIND[2][1])
    disc(made, *WIND_LAMP, WIND[2][1] + 0.0008, LAMP)
    one = made.soup()
    for place in (facing(FRAME, middle, *looks) for middle, looks in WINDS):
        yield one.placed(place)
        yield screen_in(place, "wind", (0.0, 0.0), WIND_SIZE)
        yield stand_under(place, STANDS["wind"], desks)


def build_visual_range(desks):
    """The two visual range panels: a plate that carries the photo, with its keys and knobs, before a box, and the digits."""
    made, (wide, high) = photo_plate("visual range", RANGE_PLATE, RANGE_FOOT, RANGE_KEYS, RANGE_KNOBS), RANGE_PLATE
    sheet_of(made, (-wide / 2, -high / 2, wide / 2, high / 2), RANGE_FOOT, CREAM, way=-1)
    made.box(*RANGE_BODY, plain(CREAM))
    one = made.soup()
    for place in (facing(FRAME, middle, *looks) for middle, looks in RANGES):
        yield one.placed(place)
        yield screen_in(place, "range", *RANGE_SCREEN)
        yield stand_under(place, STANDS["visual range"], desks)


def build_wall_clock(cut, desks):
    """DN's housing with its digits, on a post: it hung on the dark screen's arm."""
    place = facing(FRAME, CLOCK[0], *CLOCK[1])
    return join([finish(*cut.part("wall clock")), screen_in(place, "clock", (0.0, 0.0), CLOCK_SIZE), stand_under(place, STANDS["wall clock"], desks)])


def build_extinguisher(cut):
    """DN's extinguisher, cut down, on a bracket."""
    made = Parts()
    for low, high in BRACKET:
        made.box(low, high, plain(CONSOLE))
    return join([finish(*cut.part("extinguisher"), CUT_TO["extinguisher"]), made.soup()])


def build_devices(cut, desks):
    """Every group of screens with their housings and stands, by its name."""
    made = {group: [] for group in GROUP_OF.values()}
    for name in MONITORS:
        made[GROUP_OF[kind_of(name)]].append((build_office_monitor if name in OFFICE else build_flat_monitor)(name, desks))
    made |= {"voice screens": build_voice_screens(desks), "wind displays": build_wind_displays(desks), "visual range": build_visual_range(desks)}
    made = {group: join(parts) for group, parts in made.items()}
    return made | {"wall clock": build_wall_clock(cut, desks), "extinguisher": build_extinguisher(cut)}


# ================================================================ where the things stand
def spots_of(level, box):
    """Nine places under what a thing takes up of its desk: left, near the wall, right, near the person, about its place."""
    left, back, right, front = box
    across, along_it = (np.linspace(low + DESK_INSET, high - DESK_INSET, 3) for low, high in ((left, right), (back, front)))
    return [level.world((x, y, 0.0)) for x in across for y in along_it]


def standing(row, box, desks):
    """The place of a thing on the highest desk under it. row holds its middle in the plan and its bearing."""
    at, bearing = row[:2]
    level = facing(FRAME, (*at, 0.0), bearing)
    return facing(FRAME, (*at, max(desks.heights(spots_of(level, box)))), bearing)


def prop(place, box, desks):
    """The block under what of a thing hangs over the lower part of its desk."""
    made, (left, back, right, front) = Parts(), box
    low = min(desks.heights(spots_of(place, box))) - place.point[2]
    made.box((left, back, low), (right, front, 0.002), plain(CONSOLE), ends=(False, False))
    return made.soup().placed(place)


def on_wall(side, out, left, z):
    """The place of a thing on the wall that stands on a bearing: so far from the axis, to the left of the wall's middle, and up."""
    way = ray(FRAME, side, 0)
    return facing(FRAME, out * way + left * np.array([-way[1], way[0], 0.0]) + [0.0, 0.0, z], side + 180.0)


def leaning(place, spot, lean):
    """The place of a part that leans back on a thing whose own place is upright."""
    return facing(FRAME, place.world(spot), bearing_of(place), lean)


# ================================================================ more shapes
def plate_on(made, box, start, shape, look):
    """A plate that stands out from a face, closed in front. shape is how far its front lies before the face, and the bevel of its edge, or 0."""
    (x0, z0, x1, z1), (front, bevel) = box, shape
    ring = lambda y, less: [(x0 + less, y, z0 + less), (x1 - less, y, z0 + less), (x1 - less, y, z1 - less), (x0 + less, y, z1 - less)]
    rings = [ring(start, 0.0), ring(front - bevel, 0.0), ring(front, bevel)] if bevel else [ring(start, 0.0), ring(front, 0.0)]
    made.loft(rings, look, (False, True))


def upright(made, middle, rings, sides, look, *, ends=(False, True)):
    """A round shape about an upright axle: rings hold height and radius, from below or from above."""
    x, y = middle
    turns = 2 * np.pi * (np.arange(sides) + 0.5) / sides
    made.loft([[(x + r * math.cos(t), y + r * math.sin(t), z) for t in turns] for z, r in rings], look, ends)


def level_ring(box, less, z):
    """The corners of a rectangle of the plan at a height, or at one for its edge near the wall and one for its edge near the person."""
    left, back, right, front = box
    far, near = z if isinstance(z, tuple) else (z, z)
    return [(left + less, back + less, far), (right - less, back + less, far), (right - less, front - less, near), (left + less, front - less, near)]


def picture_from_above(name, box):
    """The place in its sheet of a point of a thing whose picture is laid on it from above, its upper edge at the wall."""
    place, (left, back, right, front) = picture_place(SHEETS, name), box
    return lambda p: place((p[0] - left) / (right - left), (front - p[1]) / (front - back))


def moved(soup, by):
    """A copy that stands elsewhere in the same axes."""
    return Soup(soup.corners + np.asarray(by), soup.normals, soup.material, soup.paint, soup.uv)


def photo_plate(picture, size, foot, keys, knobs):
    """A flat plate that carries a photo, about the middle of its face, with raised keys that carry their part of it, and round knobs."""
    made, _, _ = panel(Front(picture, size, (size,), (), None), foot, SHEETS, BLACK)
    uv = picture_over(SHEETS, picture, size)
    for x0, z0, x1, z1, high in keys:
        made.loft([[(x, y, z) for x, z in ((x0, z0), (x1, z0), (x1, z1), (x0, z1))] for y in (-0.001, high)], IN_PICTURES, (False, True), uv)
    for x, z, *more in knobs:
        knob(made, (x, z), *more)
    return made


# ================================================================ cupboard doors
def slat():
    """One slat of a door, about its middle: a hood with rounded upper ends, of twelve triangles, dark where it opens downward."""
    (half, high, deep), (ridge, low), made, look = SLAT, SLAT_RIDGE, Parts(), plain(CUPBOARD)
    top = lambda side: (side * ridge, deep, low)
    end = lambda side: [(side * half, 0.0, -high), *((side * (half - a), 0.0, b * high) for a, b in SLAT_END)]
    left, right = end(-1), end(1)
    for one, two, paint in ((left[0], right[0], SLAT_UNDER), (left[-1], right[-1], CUPBOARD)):
        made.face([one, two, top(1), top(-1)], plain(paint), (0, 1, 0))
    for side, points in ((-1, left), (1, right)):
        for one, two in pairwise(points):
            made.face([one, two, top(side)], look, (0, 1, 0))
    return made.soup()


def slats_of(door):
    """The two columns of slats of a door."""
    one, (count, low, high) = slat(), door.slats
    return join([moved(one, (x, DOOR_THICK, z)) for x in door.columns for z in np.linspace(low, high, count)])


def door_of(door):
    """A door with its joint, slats, handle, lock and hinges, right and up of the right edge and the foot of its cupboard."""
    made, (left, foot, right, head) = Parts(), door.box
    corners = (left, foot), (right, foot), (right, head), (left, head)
    made.loft([[(x, y, z) for x, z in corners] for y in (0.0, DOOR_THICK)], plain(CUPBOARD), (False, False))
    across, up = (low + (high - low) * np.array(cuts) for low, high, cuts in ((left, right, DOOR_GRID[0]), (foot, head, DOOR_GRID[1])))
    for (x0, x1), (z0, z1) in ((x, z) for x in pairwise(across) for z in pairwise(up)):
        sheet_of(made, (x0, z0, x1, z1), DOOR_THICK, CUPBOARD)
    border(made, door.box, (left + JOINT_WIDE, foot + JOINT_WIDE, right - JOINT_WIDE, head - JOINT_WIDE), DOOR_THICK + OVER, BLACK)
    wide, high, front = HANDLE
    plate_on(made, (door.handle - wide, HANDLE_UP - high, door.handle + wide, HANDLE_UP + high), 0.0, (front, 0.003), plain(CONSOLE))
    over, radius, out = LOCK
    made.lathe((door.handle, front - 0.001, HANDLE_UP + over), ((0.0, radius), (out - front, 0.85 * radius)), KNOB_SIDES, plain(PALE))
    x, *ups = door.hinges
    for z in ups:
        plate_on(made, (x - HINGE[0], z - HINGE[1], x + HINGE[0], z + HINGE[1]), 0.0, (HINGE[2], 0.0), plain(BLACK))
    if door.plate:
        grille_and_socket(made)
    return join([made.soup(), slats_of(door)])


def grille_and_socket(made):
    """The plate with three slots at the head of a short door, and the socket under its foot."""
    outer, inner, (edge, front) = GRILLE
    plate_on(made, outer, 0.0, (front, front - edge), plain(CUPBOARD))
    sheet_of(made, inner, front + OVER, HOUSING)
    (middle, ups), (half, fall, high) = GRILLE_SLOTS
    across = np.linspace(-1.0, 1.0, 5)
    for z in ups:
        for a, b in pairwise(across):
            points = [(a, 0.0), (b, 0.0), (b, high), (a, high)]
            made.face([(middle + half * x, front + 2 * OVER, z - fall * x * x + up) for x, up in points], plain(DIAL), (0, 1, 0))
    plate_on(made, SOCKET, 0.0, (0.0048, 0.0015), plain(WHITE))
    for spot in SOCKET_HOLES:
        disc(made, spot, 0.0130, 0.0048 + OVER, BLACK)


def door_places():
    """Every door that is built, and the place of its cupboard's right edge and foot."""
    for side, out, z, cupboards in CUPBOARDS:
        for left, doors in cupboards:
            for name in doors:
                yield name, on_wall(side, out, left, z)


def build_doors():
    made = {name: door_of(door) for name, door in DOORS.items()}
    return join([made[name].placed(place) for name, place in door_places()])


def one_door_too_many():
    """The slats of one more tall door, laid over those of the first, for the proof that the budget is held."""
    name, place = next(iter(door_places()))
    return moved(slats_of(DOORS[name]), (0.0, 0.003, 0.0)).placed(place)


# ================================================================ jack plates
def jack_plate():
    """The long plate in the middle of a bay, with two dark blocks of four jacks, right of the bay's middle and up of its foot."""
    made = Parts()
    plate_on(made, JACK_PLATE, 0.0, JACK_THICK, plain(CREAM))
    ups, wide, narrow = JACK_HOLE
    for box in JACK_BLOCKS:
        plate_on(made, box, JACK_THICK[0] - 0.001, (JACK_BLOCK_THICK, 0.0), plain(DARK))
        middle = (box[0] + box[2]) / 2
        for x in JACK_HOLES:
            disc(made, (middle + x, ups), wide, JACK_BLOCK_THICK + OVER, PALE, sides=6)
            disc(made, (middle + x, ups), narrow, JACK_BLOCK_THICK + 2 * OVER, BLACK, sides=5)
    return made.soup()


def small_plate():
    """The plate on either side of it, about its own middle: a pale field with three jacks and a label, and the strap that leads the cords."""
    made, front = Parts(), JACK_THICK[0]
    plate_on(made, SMALL_PLATE, 0.0, JACK_THICK, plain(WHITE))
    sheet_of(made, SMALL_FIELD, front + OVER, CREAM)
    sheet_of(made, SMALL_LABEL, front + 2 * OVER, DARK)
    across, up, radius = SMALL_JACKS
    for x in across:
        disc(made, (x, up), radius, front + 2 * OVER, BLACK)
    for spot in SMALL_SCREWS:
        disc(made, spot, 0.0050, front + OVER, PALE, sides=4)
    line, (foot, head) = STRAP
    for (x0, y0), (x1, y1) in pairwise(line):
        made.face([(x0, y0, foot), (x1, y1, foot), (x1, y1, head), (x0, y0, head)], f"cab_metal {METAL}", (0, 1, 0))
        made.face([(x0, 0.0, head), (x1, 0.0, head), (x1, y1, head), (x0, y0, head)], f"cab_metal {METAL}", (0, 0, 1))
    return made.soup()


def pink_label():
    """The pink label beside a bay, about its own middle and up of its foot."""
    made, front = Parts(), JACK_THICK[0]
    plate_on(made, LABEL, 0.0, JACK_THICK, plain(PALE))
    sheet_of(made, LABEL_FACE, front + OVER, PINK)
    sheet_of(made, LABEL_SLOT, front + 2 * OVER, HOUSING)
    for spot in LABEL_HOLES:
        disc(made, spot, 0.0060, front + 3 * OVER, BLACK, sides=6)
    (x, z), radius, out = LABEL_KNOB
    made.lathe((x, 0.0, z), ((front, radius), (out, 0.9 * radius)), 6, plain(HOUSING))
    return made.soup()


def build_jack_plates():
    long, small, label = jack_plate(), small_plate(), pink_label()
    for side, out, left, z, pink in JACKS:
        parts = [long, *(moved(small, (x, 0.0, 0.0)) for x in SMALL_PLATES)]
        if pink:
            parts.append(moved(label, (pink[0], 0.0, pink[1])))
        yield join(parts).placed(on_wall(side, out, left, z))


# ================================================================ keyboards
def radar_places(desks):
    """The place of each radar keyboard: the foot of its key plate, which lies a little over that of its tray."""
    for row in RADAR_KEYBOARDS:
        place = standing(row, TRAY_BOX, desks)
        yield (*place.point[:2], place.point[2] - TRAY[0][2]), row[1]


def radar_keyboards(desks):
    """The seven keyboards of the radar. Their block of keys fills its picture, row by row."""
    keys = KeyPicture(left=0.0, wide=KEY_SHEET[0] / 10, size=KEY_SHEET, rows=key_rows())
    return build_radar_keyboards(FRAME, RadarKeyboards(tuple(radar_places(desks)), keys, ball_right=True), SHEETS, DEVICE_PAINTS)


def surface_keyboard():
    """A flat body whose top carries the photo, and one raised strip for each row of keys, which carries its part."""
    made, uv, (edge, top) = Parts(), picture_from_above("surface keys", SURFACE_BOX), SURFACE_HIGH
    ring = lambda less, z: level_ring(SURFACE_BOX, less, z)
    made.loft([ring(0.0, 0.0), ring(0.0, edge), ring(top - edge, top)], plain(HOUSING), (False, False))
    made.face(ring(top - edge, top), IN_PICTURES, (0, 0, 1), uv)
    (left, right), (head, slope) = SURFACE_BLOCK, SURFACE_KEYS
    for far, near in SURFACE_ROWS:
        box = (left, far, right, near)
        made.loft([level_ring(box, 0.0, top - 0.001), level_ring(box, slope, head)], IN_PICTURES, (False, True), uv)
    return made.soup()


def ball_pad():
    """The pad beside it: a block of plain keys, and a ball that stands half out of a raised field."""
    made, (edge, top) = Parts(), PAD_HIGH
    ring = lambda less, z: level_ring(PAD_BOX, less, z)
    made.loft([ring(0.0, 0.0), ring(0.0, edge), ring(top - edge, top)], plain(HOUSING), (False, False))
    made.face(ring(top - edge, top), plain(BLACK), (0, 0, 1))
    across, along_it, (half, head) = PAD_KEYS
    for i, j in ((i, j) for i in range(len(across)) for j in range(len(along_it))):
        x, y = across[i], along_it[j]
        looks = plain(GREEN if (i, j) in PAD_GREEN else LAMP), None, head - top, 0.0015
        key(made, (x - half, y - half), (x + half, y + half), lambda _: top, looks)
    field, high = PAD_FIELD
    made.loft([level_ring(field, 0.0, top - 0.001), level_ring(field, 0.002, high)], plain(DARK), (False, True))
    middle, radius, rise = PAD_BALL
    upright(made, middle, [(high - 0.001 + rise * math.sin(a), radius * math.cos(a)) for a in np.radians((0, 30, 60))], 12, plain(CREAM))
    return made.soup()


def build_surface_keyboards(desks):
    board, pad = surface_keyboard(), ball_pad()
    for row in SURFACE_KEYBOARDS:
        place = standing(row, SURFACE_BOX, desks)
        yield board.placed(place)
        if min(desks.heights(spots_of(place, SURFACE_BOX))) < place.point[2] - DESK_STEP:
            yield prop(place, KEYBOARD_BLOCK, desks)
    for row in BALL_PADS:
        yield pad.placed(standing(row, PAD_BOX, desks))


def computer_keyboard():
    """A flat dark body whose top carries the photo of the keys."""
    made = Parts()
    ring = level_ring(COMPUTER_BOX, 0.0, COMPUTER_HIGH)
    made.loft([level_ring(COMPUTER_BOX, 0.0, 0.0), ring], plain(KEYBOARD), (False, False))
    made.face(ring, IN_PICTURES, (0, 0, 1), picture_from_above("computer keys", COMPUTER_BOX))
    return made.soup()


def blue_keyboard():
    """The one on a white case: its keys are a raised plate with the same photo."""
    made, (_, back, _, front) = Parts(), BLUE_BOX
    made.loft([level_ring(BLUE_BOX, 0.0, 0.0), level_ring(BLUE_BOX, 0.004, BLUE_HIGH)], plain(WHITE), (False, True))
    height = lambda y: float(np.interp(y, (back, front), BLUE_HIGH))
    far, near = height(BLUE_KEYS[1]), height(BLUE_KEYS[3])
    rings = [level_ring(BLUE_KEYS, 0.0, (far - 0.001, near - 0.001)), level_ring(BLUE_KEYS, 0.003, (far + BLUE_FACE, near + BLUE_FACE))]
    made.loft(rings, IN_PICTURES, (False, True), picture_from_above("computer keys", BLUE_KEYS))
    return made.soup()


def mouse():
    """A mouse: rings of one oval, narrower toward the top."""
    made, (_, _, wide, long) = Parts(), MOUSE_BOX
    turns = 2 * np.pi * np.arange(MOUSE_SIDES) / MOUSE_SIDES
    squared = lambda x: math.copysign(abs(x) ** 0.8, x)
    oval = [(wide * squared(math.cos(t)), long * squared(math.sin(t))) for t in turns]
    made.loft([[(part * x, part * y, z) for x, y in oval] for z, part in MOUSE], plain(LAMP), (False, True))
    return made.soup()


def ball_mouse():
    """The one with a ball on top: a wedge, higher at its far end."""
    made, (_, back, _, front) = Parts(), BALL_MOUSE_BOX
    height = lambda y: float(np.interp(y, (back, front), BALL_MOUSE_HIGH))
    made.loft([level_ring(BALL_MOUSE_BOX, 0.004, 0.0), level_ring(BALL_MOUSE_BOX, 0.0, BALL_MOUSE_HIGH)], plain(CREAM), (False, True))
    for x0, y0, x1, y1 in (*BALL_MOUSE_KEYS, BALL_MOUSE_BAR):
        made.face([(x, y, height(y) + OVER) for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))], plain(BLACK), (0, 0, 1))
    middle, radius, rise = BALL_MOUSE_BALL
    low = height(middle[1]) - 0.004
    upright(made, middle, [(low + rise * math.sin(a), radius * math.cos(a)) for a in np.radians((0, 30, 60))], KNOB_SIDES, plain(DARK))
    return made.soup()


def build_computer_keyboards(desks):
    """The computer keyboards, the blue one, the mice and the one with a ball."""
    kinds = (
        (computer_keyboard(), COMPUTER_KEYBOARDS, COMPUTER_BOX),
        (blue_keyboard(), (BLUE_KEYBOARD,), BLUE_BOX),
        (mouse(), MICE, MOUSE_BOX),
        (ball_mouse(), (BALL_MOUSE,), BALL_MOUSE_BOX),
    )
    return [one.placed(standing(row, box, desks)) for one, rows, box in kinds for row in rows]


# ================================================================ machines
def printer_places(desks):
    return [standing(row, PRINTER_BOX, desks) for row in PRINTERS]


def printer_body(long):
    """The box of a strip printer with its slot, and the chute that comes down from it, so long."""
    made, (left, back, right, front) = Parts(), PRINTER_BOX
    made.box((left, back, 0.0), (right, front, PRINTER_HIGH), plain(CONSOLE), ends=(False, True))
    sheet_of(made, (left, 0.0, right, PRINTER_HIGH), front + OVER, DARK)
    sheet_of(made, (left, 0.0, right, PRINTER_HIGH), back - OVER, DARK, way=-1)
    sheet_of(made, PRINTER_SLOT, front + 2 * OVER, BLACK)
    low, high = PRINTER_JOINT
    for x, way in ((left - OVER, -1), (right + OVER, 1)):
        made.face([(x, back, low), (x, front, low), (x, front, high), (x, back, high)], plain(BLACK), (way, 0, 0))
    x0, x1, top = CHUTE
    start, end = (front - 0.002, top), (front + long, 0.002)
    made.face([(x0, *start), (x1, *start), (x1, *end), (x0, *end)], plain(CONSOLE), (0, 0, 1))
    for x in (x0, x1):
        wall = [(x, *start), (x, *end), (x, end[0], end[1] + CHUTE_WALL), (x, start[0], start[1] + CHUTE_WALL)]
        for way in (-1, 1):
            made.face(wall, plain(CONSOLE), (way, 0, 0))
    return made.soup()


def printer_unit(place):
    """The part of a strip printer that leans back over the slot, with its window and its blue key."""
    corners, (forward, up), (thick, lean) = PRINTER_UNIT
    foot, made = leaning(place, (0.0, forward, up), lean), Parts()
    box = (*corners[0], *corners[2])
    plate_on(made, box, -0.004, (thick, 0.003), plain(DARK))
    front = Place(foot.world((0.0, thick, 0.0)), foot.ways)
    spot, (wide, high) = PRINTER_WINDOW
    sheet_of(made, (spot[0] - wide / 2, spot[1] - high / 2, spot[0] + wide / 2, spot[1] + high / 2), thick + 0.0004, BLACK)
    at, *more = PRINTER_KNOB
    keys = Parts()
    knob(keys, at, *more, "#2F4F86")
    lifted(made, keys, thick)
    return join([made.soup().placed(foot), screen_in(front, "printer", spot, (0.060, 0.024))])


def build_printers(desks):
    for place, (*_, long) in zip(printer_places(desks), PRINTERS, strict=True):
        yield printer_body(long).placed(place)
        yield printer_unit(place)
        if min(desks.heights(spots_of(place, PRINTER_BOX))) < place.point[2] - DESK_STEP:
            yield prop(place, PRINTER_BLOCK, desks)


def wind_shear_box():
    """A pale box round a dark screen, with a flap and a speaker under it."""
    made = Parts(CREAM)
    framed(made, SHEAR, SCREEN)
    sheet_of(made, SHEAR[0], SHEAR[2][0], CREAM, way=-1)
    left, foot, right, head = SHEAR_FLAP
    border(made, SHEAR_FLAP, (left + 0.002, foot + 0.002, right - 0.002, head - 0.002), OVER, HOUSING)
    (x, z), radius = SHEAR_SPEAKER
    disc(made, (x, z), radius, OVER, PALE)
    for up in (-0.012, -0.004, 0.004, 0.012):
        sheet_of(made, (x - 0.018, z + up - 0.0018, x + 0.018, z + up + 0.0018), 2 * OVER, DIAL)
    return made.soup()


def build_wind_shear(desks):
    """The two wind shear boxes: the first on a foot, the second on an arm of the pole behind it."""
    one, places = wind_shear_box(), [facing(FRAME, middle, *looks) for middle, looks in WINDSHEARS]
    for place in places:
        yield one.placed(place)
        yield screen_in(place, "wind shear", *SHEAR_SCREEN)
    yield stand_under(places[0], STANDS["wind shear"], desks)
    (x, y), radius, head = SHEAR_POLE
    foot = facing(FRAME, places[1].point, bearing_of(places[1]))
    low = min(desks.heights([foot.world((x, y, 0.0))])) - foot.point[2]
    made = Parts()
    upright(made, (x, y), ((low, radius), (head, radius)), KNOB_SIDES, plain(CONSOLE))
    for corner, other in SHEAR_ARM:
        made.box(corner, other, plain(CONSOLE))
    yield made.soup().placed(foot)


def build_clearance_rack(desks):
    """The rack behind the white keyboard: a dark box with the three units, each a photo with its raised parts."""
    place, made, (left, back, right, front) = standing(RACK, RACK_BOX, desks), Parts(), RACK_BOX
    made.box((left, back, 0.0), (right, front, RACK_HIGH), plain(CONSOLE), ends=(False, True))
    yield made.soup().placed(place)
    for picture, (x0, z0, x1, z1), out, keys, knobs in RACK_PANELS:
        x, z = (x0 + x1) / 2, (z0 + z1) / 2
        keys = [(a - x, b - z, c - x, d - z, high) for a, b, c, d, high in keys]
        knobs = [(a - x, b - z, *more) for a, b, *more in knobs]
        unit = photo_plate(picture, (x1 - x0, z1 - z0), front - out - 0.001, keys, knobs)
        yield unit.soup().placed(Place(place.world((x, out, z)), place.ways))


def build_toaster(desks):
    """The toaster oven: a metal box with a dark door that leans back a little, its handle and three knobs."""
    place, made, metal = standing(TOASTER, TOASTER_BOX, desks), Parts(), f"cab_metal {METAL}"
    made.prism(TOASTER_SIDE, lambda p, x: (x, p[0], p[1]), (TOASTER_BOX[0], TOASTER_BOX[2]), metal)
    (y, z), lean = TOASTER_FRONT
    front, face = leaning(place, (0.0, y, z), lean), Parts()
    sheet_of(face, TOASTER_DOOR, OVER, DARK)
    sheet_of(face, TOASTER_PANE, 2 * OVER, DIAL)
    for low, high in TOASTER_BAR:
        face.box(low, high, metal)
    x, ups, radius, out = TOASTER_KNOBS
    for z in ups:
        knob(face, (x, z), radius, out, BLACK)
    return join([made.soup().placed(place), face.soup().placed(front)])


def round_front(less, z):
    """The outline of the white coffee machine at a height: round before, with rounded corners behind."""
    left, back, right, front = COFFEE_BOX
    wide, corner = (right - left) / 2 - less, COFFEE_CORNER
    turns = np.linspace(0.0, np.pi, COFFEE_TURNS + 1)
    points = [(wide * math.cos(t), front - right + wide * math.sin(t), z) for t in turns]
    for x, first in ((-1, 180), (1, 270)):
        about = x * (wide - corner), back + less + corner
        points += [(about[0] + corner * math.cos(t), about[1] + corner * math.sin(t), z) for t in np.radians((first, first + 45, first + 90))]
    return points


def build_white_coffee_machine(desks):
    """The white coffee machine: foot with its tray, column, head and lid, all of one plan."""
    made, body, lid = Parts(), plain(COFFEE_PAINT), plain(COFFEE_LID)
    level = lambda *rings: [round_front(less, z) for less, z in rings]
    made.loft(level((0.0, 0.0), (0.0, 0.030), (0.003, 0.034)), body, (False, True))
    forward, radius, high = COFFEE_TRAY
    upright(made, (0.0, forward), ((0.0335, radius), (high, radius)), 16, plain(HOUSING))
    left, back, right, _ = COFFEE_BOX
    behind = [(x, y, z) for x, y, z in round_front(0.0, 0.0) if y < back + COFFEE_CORNER + 0.001]
    made.loft([[(x, y, z) for x, y, _ in behind] + [(right, -0.012, z), (left, -0.012, z)] for z in (0.030, 0.170)], body, (False, False))
    made.loft(level((0.006, 0.164), (0.0, 0.176), (0.0, 0.246)), body, (True, True))
    made.loft(level((0.003, 0.247), (-0.002, 0.250), (-0.002, 0.268), (0.004, 0.2745)), lid, (True, True))
    for forward, radius, paint in COFFEE_BUTTONS:
        upright(made, (0.0, forward), ((0.2735, radius), (0.2755, radius)), 16, plain(paint))
    return made.soup().placed(standing(COFFEE, COFFEE_BOX, desks))


def build_microwave_oven():
    """The microwave in the case behind the sixth chair: door, handle, display and knob before a metal box."""
    made, metal = Parts(), f"cab_metal {METAL}"
    made.box(*MICROWAVE_BOX, metal)
    front = MICROWAVE_BOX[1][1]
    for box, paint, over in ((MICROWAVE_DOOR, DARK, 1), (MICROWAVE_PANE, DIAL, 2), (MICROWAVE_KEYS, DARK, 1), (MICROWAVE_DISPLAY, SCREEN, 2)):
        sheet_of(made, box, front + over * OVER, paint)
    for low, high in (MICROWAVE_BAR, *MICROWAVE_FEET):
        made.box(low, high, metal)
    dial = Parts()
    knob(dial, *MICROWAVE_KNOB, HOUSING)
    lifted(made, dial, front)
    return made.soup().placed(facing(FRAME, MICROWAVE_PLACE[0], MICROWAVE_PLACE[1]))


def build_computer_case(desks):
    made, (left, back, right, front) = Parts(), CASE_BOX
    made.box((left, back, 0.0), (right, front, CASE_HIGH), plain(HOUSING), ends=(False, True))
    for k, (box, paint) in enumerate(zip(CASE_FACES, (DARK, HOUSING), strict=True)):
        sheet_of(made, box, front + (k + 1) * OVER, paint)
    return made.soup().placed(standing(CASE, CASE_BOX, desks))


# ================================================================ small things
def lying(row, box, desks, over):
    """The place of a flat thing that lies on a desk with its face up, so far over it. The thing's up is away from its reader."""
    place = standing(row, box, desks)
    return facing(FRAME, place.point + [0.0, 0.0, over], row[1], 90.0)


def build_clipboard(desks):
    """A board with round corners and its clip: a bar on the paper and a lever that stands off."""
    (wide, high, radius), made, metal = CLIPBOARD_SIZE, Parts(), f"cab_metal {METAL}"
    x, z = wide / 2 - radius, high / 2 - radius
    corners = ((x, z, 0), (-x, z, 90), (-x, -z, 180), (x, -z, 270))
    rim = [(a + radius * math.cos(t), b + radius * math.sin(t)) for a, b, q in corners for t in np.radians((q, q + 45, q + 90))]
    made.loft([[(x, y, z) for x, z in rim] for y in (-CLIPBOARD_THICK, 0.0)], plain(CLIPBOARD_PAINT), (False, False))
    for one, two in pairwise([*rim, rim[0]]):  # from the middle out, or its shading would show a crease
        made.face([(0.0, 0.0, 0.0), (one[0], 0.0, one[1]), (two[0], 0.0, two[1])], plain(CLIPBOARD_PAINT), (0, 1, 0))
    made.box(*CLIP_BAR, metal)
    made.loft([[(x, y + d, z) for d, z in ((0, -half), (0, half), (CLIP_THICK, half), (CLIP_THICK, -half))] for x, y, half in CLIP_LEVER], metal)
    return made.soup().placed(lying(CLIPBOARD, (-wide / 2, -high / 2, wide / 2, high / 2), desks, CLIPBOARD_THICK))


def build_papers(desks):
    """The papers, each over its hole: the desk is asked beside it."""
    for picture, middle, (wide, high), bearing in PAPERS:
        sheet = upright_face((wide, high), 0.0, IN_PICTURES, picture_over(SHEETS, picture, (wide, high)))
        x, y = wide / 2 + PAPER_BESIDE, high / 2 + PAPER_BESIDE
        yield sheet.placed(lying((middle, bearing), (-x, -y, x, y), desks, PAPER_OVER))


def build_cup(desks):
    """A cup that one sees into, with its pens."""
    middle, radius, high = CUP
    low = max(desks.heights([middle]))
    (wall, deep), made, look = CUP_WALL, Parts(), plain(HOUSING)
    upright(made, middle, ((low, radius), (low + high, radius), (low + high + 0.001, radius - wall)), 12, look, ends=(False, False))
    turns = 2 * np.pi * (np.arange(12) + 0.5) / 12
    ring = lambda z: [np.array([middle[0] + (radius - wall) * math.cos(t), middle[1] + (radius - wall) * math.sin(t), z]) for t in turns]
    upper, lower, axle = ring(low + high + 0.001), ring(low + high - deep), np.array([*middle, low + high])
    for i in range(12):
        j = (i + 1) % 12
        made.face([upper[i], upper[j], lower[j], lower[i]], plain(DARK), axle - (upper[i] + upper[j]) / 2)
    made.face(lower, plain(DARK), (0, 0, 1))
    yield made.soup()
    for foot, head, reach, paint in PENS:
        ends = [np.array([middle[0] + x, middle[1] + y, low + z]) for (x, y), z in ((foot, high - deep - 0.002), (head, reach))]
        yield from_solid(tube("pen", ends, PEN_R, "cab_plain", 6, across=(1, 0, 0)), "cab_plain", paint)


def build_tape_and_stapler(desks):
    """The tape dispenser with its roll, and the stapler."""
    made, box = Parts(), (-TAPE_WIDE, -0.079, TAPE_WIDE, 0.079)
    place = standing(TAPE, box, desks)
    made.prism(TAPE_SIDE, lambda p, x: (x, p[0], p[1]), (-TAPE_WIDE, TAPE_WIDE), plain(BLACK))
    yield made.soup().placed(place)
    (forward, up), (radius, core), half = TAPE_ROLL
    roll = Parts()
    roll.lathe((0.0, 0.0, 0.0), ((-half, radius), (half, radius)), 16, plain(PALE), (True, True))
    for way in (-1, 1):
        turned = Parts()
        disc(turned, (0.0, 0.0), core, half + OVER, DARK)
        yield turned.soup().placed(facing(FRAME, place.world((0.0, forward, up)), TAPE[1] + way * 90.0))
    yield roll.soup().placed(facing(FRAME, place.world((0.0, forward, up)), TAPE[1] + 90.0))
    made, (left, back, right, front) = Parts(), STAPLER_FOOT
    made.box((left, back, 0.0), (right, front, 0.012), plain(BLACK), ends=(False, True))
    made.prism(STAPLER_ARM, lambda p, x: (x, p[0], p[1]), (-STAPLER_WIDE, STAPLER_WIDE), plain(LAMP))
    made.box((-STAPLER_WIDE, back + 0.010, 0.010), (STAPLER_WIDE, back + 0.040, 0.024), plain(LAMP), ends=(False, False))
    yield made.soup().placed(standing(STAPLER, STAPLER_FOOT, desks))


def build_writing_pad(desks):
    made, place = Parts(), standing(WRITING_PAD, WRITING_BOX, desks)
    for box, high, paint in zip((WRITING_BOX, WRITING_EDGE), WRITING_HIGH, (WHITE, BLACK), strict=True):
        made.loft([level_ring(box, 0.0, 0.0), level_ring(box, 0.0, high)], plain(paint), (False, True))
    return made.soup().placed(place)


def build_desk_lamp(desks):
    """The desk lamp: a round foot with its switch, a bent arm, and a small dark head that looks down."""
    middle = np.array(DESK_LAMP)
    low, made = max(desks.heights([DESK_LAMP])), Parts()
    upright(made, middle, [(low + z, radius) for z, radius in LAMP_FOOT], 16, plain(CONSOLE))
    spot, radius, high = LAMP_SWITCH
    upright(made, middle + spot, ((low + 0.029, radius), (low + high, 0.8 * radius)), 8, plain(BLACK))
    yield made.soup()
    radii, thick = LAMP_THICK
    for line, wide, paint in ((LAMP_ARM, thick, CONSOLE), (LAMP_HEAD, radii, BLACK)):
        yield from_solid(tube("lamp", np.array(line) + [*middle, low], wide, "cab_plain", 8, across=(1, 0, 0)), "cab_plain", paint)


def build_wall_things():
    """What hangs on the two walls by the kitchen: five switch plates, soap dispenser, fire alarm and fire panel."""
    (wide, high, thick), (slot, lever) = SWITCH_PLATE, SWITCH_KEY
    made = Parts()
    for x, paint, has_lever in SWITCH_ROW:
        plate_on(made, (x - wide, -high, x + wide, high), 0.0, (thick, 0.003), plain(paint))
        for z in (0.0,) if has_lever else (-0.034, 0.030):
            half = slot if has_lever else (0.0022, 0.0022)
            sheet_of(made, (x - half[0], z - half[1], x + half[0], z + half[1]), thick + OVER, DIAL)
        if has_lever:
            half, up, out = lever
            plate_on(made, (x - half, -0.018, x + half, up - 0.018), thick, (out, 0.0), plain(WHITE))
    yield made.soup().placed(facing(FRAME, *SWITCHES))
    made = Parts()
    made.prism(SOAP_SIDE, lambda p, x: (x, p[0], p[1]), (-SOAP_WIDE, SOAP_WIDE), plain(WHITE))
    sheet_of(made, SOAP_WINDOW, SOAP_SIDE[3][0] + OVER, HOUSING)
    made.box(*SOAP_LEVER, plain(PALE))
    yield made.soup().placed(facing(FRAME, *SOAP))
    made, front = Parts(), FIRE_THICK[0]
    plate_on(made, FIRE_BODY, 0.0, FIRE_THICK, plain(RED))
    for box, paint in ((FIRE_BAR, BLACK), *((box, WHITE) for box in FIRE_PULL)):
        sheet_of(made, box, front + OVER, paint)
    disc(made, *FIRE_DISC, front + OVER, WHITE)
    yield made.soup().placed(facing(FRAME, *FIRE_ALARM))
    made = Parts()
    plate_on(made, FIRE_PANEL_BOX, 0.0, (0.0064, 0.0020), plain(CREAM))
    sheet_of(made, FIRE_WINDOW, 0.0064 + OVER, WHITE)
    yield made.soup().placed(facing(FRAME, *FIRE_PANEL))


# ================================================================ under the ceiling
def build_all_lamps():
    """The forty-four lamps, each with a neck that ends in its track or, where there is none, just under the ceiling."""
    for row in LAMPS:
        top = next(z for lens, z in NECK_TOPS if row[2] < lens)
        yield build_lamps((row,), (top - row[2]) / -row[5], LAMP)


def build_tracks():
    """The tracks, open above where nobody sees them, and two hangers for each that does not lie against the ceiling."""
    for corners, low in TRACKS:
        for one, two in pairwise(np.array(corners)):
            way, middle = two - one, (one + two) / 2
            place = facing(FRAME, (*middle, low), AXIS - math.degrees(math.atan2(way[1], way[0])))
            half, made = np.linalg.norm(way) / 2, Parts()
            made.box((-TRACK_HALF, -half, 0.0), (TRACK_HALF, half, TRACK_HIGH), plain(LAMP), ends=(True, False))
            for part in HANGER_AT if low + 2 * TRACK_HIGH < CEILING[2] else ():
                y = (2 * part - 1) * half
                made.box((-HANGER, y - HANGER, TRACK_HIGH - 0.001), (HANGER, y + HANGER, CEILING[2] - low + 0.001), plain(LAMP), ends=(False, False))
            yield made.soup().placed(place)


def build_light_panels():
    """The four light panels, which are off: a frame and the pane in it, level and seen from below alone."""
    made, down = Parts(), (0, 0, -1)
    for x, y, long, broad in LIGHT_PANELS:
        ring = lambda less, x=x, y=y, long=long, broad=broad: [
            (x + i * (long - less), y + j * (broad - less), LIGHT_PANEL_Z) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))
        ]
        outer, inner = ring(0.0), ring(LIGHT_PANEL_RIM)
        for i in range(4):
            j = (i + 1) % 4
            made.face([outer[i], outer[j], inner[j], inner[i]], plain(HOUSING), down)
        made.face(inner, plain(PANEL_OFF), down)
    return made.soup()


def build_discs():
    made = Parts()
    for middle in DISCS:
        upright(made, middle, DISC, DISC_SIDES, plain(WHITE))
    return made.soup()


def build_things(desks):
    """Every group of the author's that is no screen and is built anew, by its name."""
    papers = join(build_papers(desks))
    desks = Desks(np.concatenate([desks.corners, papers.corners]))  # one mouse lies on a paper, where the desk has a hole
    made = {
        "louvred doors": build_doors(),
        "lamps": join(build_all_lamps()),
        "tracks": join(build_tracks()),
        "light panels": build_light_panels(),
        "discs": build_discs(),
        "jack plates": join(build_jack_plates()),
        "radar keyboards": radar_keyboards(desks),
        "surface keyboards": join(build_surface_keyboards(desks)),
        "keyboards and mice": join(build_computer_keyboards(desks)),
        "strip printers": join(build_printers(desks)),
        "wind shear boxes": join(build_wind_shear(desks)),
        "clearance rack": join(build_clearance_rack(desks)),
        "toaster oven": build_toaster(desks),
        "white coffee machine": build_white_coffee_machine(desks),
        "microwave": build_microwave_oven(),
        "computer case": build_computer_case(desks),
        "clipboard": build_clipboard(desks),
        "papers": papers,
        "pens and tape": join([*build_cup(desks), *build_tape_and_stapler(desks), build_writing_pad(desks)]),
        "desk lamp": join(build_desk_lamp(desks)),
        "wall plates": join(build_wall_things()),
    }
    return made | {"white keyboard": white_keyboard(desks)}


def white_keyboard(desks):
    """The shared keyboard of plain keys, its body in a paint of this room."""
    made = build_flight_keyboard(FRAME, (standing(WHITE_KEYBOARD, WHITE_BOX, desks).point, WHITE_KEYBOARD[1]), WHITE)
    theirs, ours = WHITE_KEYBOARD_BODY
    made.paint = np.where(made.paint == theirs, ours, made.paint)
    return made


# ================================================================ the whole
def build(cut, leave_out_side):
    """Every group of the cab as finished triangles by its name, and the picture of each monitor by its."""
    left_out = SIDES[SIDE_BARE] if leave_out_side else None
    made = {"room": build_room(cut), "chairs": build_all_chairs(cut)}
    made |= {"sill": join([build_lining(left_out), sill_ring(FRAME, SILL, BEVEL, SILL_PAINT, left_out)])}
    made |= {"ceiling": join(ceiling_and_strip(FRAME, CEILING, STRIP_FOOT, CEILING_PAINT))}
    desks = Desks(made["room"].corners)
    made |= build_devices(cut, desks) | build_things(desks)
    for name in (cut.names[k] for k in np.unique(cut.data["group"])):
        if name not in made:
            made[name] = finish(*cut.part(name), CUT_TO.get(name))
    monitors = {name: build_monitor(FRAME, MONITORS, name, WHITE) for name in MONITORS}
    return {name: covered(without_needles(once(soup))) for name, soup in made.items()}, monitors


def without_needles(soup):
    """The triangles but for those narrower than NEEDLE."""
    long = np.linalg.norm(np.roll(soup.corners, -1, 1) - soup.corners, axis=2).max(1)
    return soup.only(2 * area(soup.corners) / long > NEEDLE)


# ================================================================ gates
def fronts():
    """What gate 5 looks at: both carpets, the ceiling, and the doors under the desk on bearing 83.3."""
    out = ray(FRAME, SIDES[0], 0)
    return (
        ("straight down at 0, 0", (0, 0, EYE), (0, 0, -1), "carpet", lambda p: p[2], RAISED, 0.01),
        ("straight down at 2.5, 1.0", (2.5, 1.0, EYE), (0, 0, -1), "carpet", lambda p: p[2], 0.0, 0.01),
        ("straight up at 0, 0", (0, 0, EYE), (0, 0, 1), "ceiling", lambda p: p[2], CEILING[2], 0.005),
        ("outward on bearing 83.3", (0, 0, 0.6), out, "cab_plain", lambda p: math.hypot(p[0], p[1]), FRONT_83, 0.02),
    )


def gate_view(report, probe):
    """Nothing stands in the view under the horizon either, but for what is allowed there. gate_closed asks from the horizon up, all round."""
    ups = np.arange(*VIEW_FREE, 0.5)
    bearings = [b for b in range(360) if not any(first <= b <= last for first, last in VIEW_BARRED)]
    free = set(open_ways(probe, FRAME, (0, 0, EYE), ups))
    met = [(b, float(u)) for b in bearings for u in ups if (b, float(u)) not in free]
    report.at_most(f"7 free from {-VIEW_FREE[0]:.0f} degrees down, but on bearings {VIEW_BARRED}: rays that meet the cab", len(met), 0)
    if met:
        report.note("7 where under the horizon, first forty", met[:40])


def gate_sill(report, probe):
    """Where no desk hides it, the sill closes the view down to DN's own wall, over the angle from which gate_closed asks all round."""
    middle = round(SIDES[SIDE_BARE])
    ways = open_ways(probe, FRAME, (0, 0, EYE), -np.arange(*SILL_SEEN, 0.2))
    ways = [way for way in ways if abs(way[0] - middle) <= SILL_WIDE]
    report.at_most(f"6 closed by the sill on bearing {middle}, from {SILL_SEEN[0]} degrees down: rays that leave the cab", len(ways), 0)


def clipped(points, way, limit):
    """The part of a flat convex face that does not lie farther along a way than a limit."""
    past, kept = [p @ way - limit for p in points], []
    for i, p in enumerate(points):
        j = (i + 1) % len(points)
        if past[i] <= 0:
            kept.append(p)
        if (past[i] <= 0) != (past[j] <= 0):
            kept.append(p + (points[j] - p) * past[i] / (past[i] - past[j]))
    return kept


def gate_roof(report, tower):
    """No face of our tower's GLB comes into the room between the stair's floor and the glass foot."""
    corners = glb.Glb(tower).corners - [0, 0, CARPET_HEIGHT]
    low, high = STAIR_FLOOR[2], GLASS.foot[0]
    planes = [(np.array([0, 0, -1.0]), -low), (np.array([0, 0, 1.0]), high)]
    planes += [(ray(FRAME, side, 0), ROOF_WITHIN + more) for side, more in zip(SIDES, FARTHER, strict=True)]
    found = []
    for face in corners[(corners[..., 2].max(1) > low) & (corners[..., 2].min(1) < high)]:
        points = list(face)
        for way, limit in planes:
            points = clipped(points, way, limit)
        found += [np.round(face, 2).tolist()] if points else []
    report.at_most(f"24 faces of our tower within {ROOF_WITHIN} m between Z {low} and {high}", len(found), 0)
    if found:
        report.note("24 which, first ten", found[:10])
    under = corners[(corners[..., 2].max(1) < low) & (np.hypot(*corners.mean(1)[:, :2].T) < ROOF_WITHIN)]
    report.note("24 the highest of our tower's faces under the floor, Z", round(float(under[..., 2].max()), 3))


def gate_weight(report, model, groups):
    """The model's limits, and every group within its budget."""
    gate_size(report, model, groups, LIMITS)
    report.note("3 triangles by group: built, budget", {name: [count, BUDGET.get(name)] for name, count in groups.items()})


class Nearer:
    """The probe as gate_monitors asks it. A ray that starts half a metre before one of CROWDED starts as near as that says instead."""

    HALF = 0.5  # metres from which gate_monitors looks at each monitor

    def __init__(self, probe):
        places = [monitor_place(FRAME, MONITORS, name) for name in CROWDED]
        self.glb, self.probe = probe.glb, probe
        self.moved = {tuple(place.world((0, self.HALF, 0))): place.world((0, near, 0)) for place, near in zip(places, CROWDED.values(), strict=True)}

    def hit(self, start, way, *reach):
        return self.probe.hit(self.moved.get(tuple(start), start), way, *reach)


def gate_second_monitor(report, probe):
    """What gate_monitors asks of the first of FREE_ONES, asked of the other."""
    for name in FREE_ONES[1:]:
        report.at_most(f"11 rays from the eye to {name} that meet something else first", before_the_eye(probe, FRAME, MONITORS, name), 0)


def gate_runways(report, probe, frame, runways, step):
    """How much of each runway's middle line the cab hides from the eye, asked at points on level ground about step metres apart.

    runways holds by name a Runway: its two ends, how many points may be hidden, and within how many metres of its second end none may be.
    """
    eye = np.array([0.0, 0.0, frame.eye])
    for name, runway in runways.items():
        one, two = (metres * ray(frame, bearing, 0) - [0, 0, frame.carpet] for bearing, metres in runway.ends)
        long = np.linalg.norm(two - one)
        points = [one + (two - one) * part for part in np.linspace(0, 1, int(long // step))]
        hidden = [p for p in points if probe.hit(eye, p - eye, 20.0)]
        report.at_most(f"23 {name}: points of {len(points)} that the cab hides", len(hidden), runway.hidden)
        near = sum(np.linalg.norm(p - two) <= runway.clear for p in hidden)
        if runway.clear:
            report.at_most(f"23 {name}: of them within {runway.clear:.0f} m of the end on bearing {runway.ends[1][0]}", near, 0)
        bearings = sorted(round((frame.axis - math.degrees(math.atan2(p[1], p[0]))) % 360, 1) for p in hidden)
        report.note(f"23 {name}: bearings of the hidden points", bearings)


def gate_threshold(report, probe, frame):
    """What the cab hides of the first metres of runway 24L: both edges and the middle, asked every 10 m from the threshold on."""
    eye = np.array([0.0, 0.0, frame.eye])
    other, end = (metres * ray(frame, bearing, 0) - [0, 0, frame.carpet] for bearing, metres in RUNWAYS["06R/24L"].ends)
    on = normalised(other - end)
    sides = [k * THRESHOLD_WIDE / 2 * np.cross(on, (0, 0, 1)) for k in (-1, 0, 1)]
    asked = [(far, end + far * on + side - eye) for far in range(0, THRESHOLD_LONG + 1, 10) for side in sides]
    hidden = [far for far, way in asked if probe.hit(eye, way, 20.0)]
    report.at_most(f"23 threshold of 24L: points of {len(asked)} that the cab hides", len(hidden), THRESHOLD_HIDDEN)
    report.at_most(f"23 threshold of 24L: of them within {THRESHOLD_FREE} m of it", sum(far <= THRESHOLD_FREE for far in hidden), 0)


def things(desks):
    """What gate 13 counts: the place of each thing and, in its own axes, two corners of the box that some part of it fills."""
    ring, lens = np.array(FOOT_RING_BOX[:3]) / 2, np.array([LAMP_BODY[-2][1], 0.0, LAMP_BODY[-2][1]])
    upright_box = lambda box, high: ((*box[:2], 0.0), (*box[2:], high))
    keys = (*TRAY_BOX[:2], TRAY[0][2]), (*TRAY_BOX[2:], BALL[2] + BALL_HIGH)
    leaf = lambda box: fills(box, (0.0, LOCK[2]))
    fills = lambda box, depths: ((box[0], depths[0], box[1]), (box[2], depths[1], box[3]))
    voice, wind = fills(VOICE_OUTER, VOICE_DEPTHS), fills(WIND[0], WIND[2])
    wide, high = RANGE_PLATE
    return {
        "chairs": [(Place((x, y, FOOT_RING_BOX[3] + floor), np.eye(3)), (-ring, ring)) for x, y, floor, _ in CHAIRS],
        "lamps": [(along(row[:3], row[3:]), (-lens, lens)) for row in LAMPS],
        "radar keyboards": [(facing(FRAME, *row), keys) for row in radar_places(desks)],
        "surface keyboards": [(standing(row, SURFACE_BOX, desks), upright_box(SURFACE_BOX, SURFACE_KEYS[0])) for row in SURFACE_KEYBOARDS],
        "door leaves": [(place, leaf(DOORS[name].box)) for name, place in door_places()],
        "strip printers": [(place, upright_box(PRINTER_BOX, PRINTER_HIGH)) for place in printer_places(desks)],
        "voice screens": [(place, voice) for place in voice_places()],
        "wind displays": [(facing(FRAME, middle, *looks), wind) for middle, looks in WINDS],
        "visual range panels": [
            (facing(FRAME, middle, *looks), ((-wide / 2, RANGE_FOOT, -high / 2), (wide / 2, RANGE_KEYS[0][4], high / 2))) for middle, looks in RANGES
        ],
    }


def measure_cab(path, out, tower):
    model = glb.Glb(path)
    report, probe = measure.Report(), Probe(model)
    groups, paints = (json.loads((out / name).read_text(encoding="utf-8")) for name in ("cab_groups.json", "cab_paints.json"))
    write_images(model, out)
    gate_weight(report, model, groups)
    gate_materials(report, model)
    gate_faces(report, model)
    gate_winding(report, probe, fronts())
    gate_closed(report, probe, FRAME, OPENINGS)
    gate_sill(report, probe)
    gate_view(report, probe)
    gate_place(report, model, FRAME, GLASS, ROOM)
    report.at_least("9 lowest point", model.corners[..., 2].min(), LOWEST)
    room = glb.Glb(out / "cab-bare.glb")
    bare = Probe(room)
    gate_sight(report, bare, FRAME, LONG_SIGHT, LONG_FREE)
    gate_sight(report, bare, FRAME, SHORT_SIGHT, SHORT_FREE)
    gate_monitors(report, Nearer(probe), FRAME, MONITORS, FREE_ONES[0])
    gate_second_monitor(report, probe)
    gate_things(report, model, things(Desks(room.corners)))
    gate_light(report, model, tuple(MONITORS))
    gate_shading(report, model, paints, PICTURED)
    gate_pictures(report, np.load(out / "cab-photos.npz"), READ)
    gate_runways(report, probe, FRAME, RUNWAYS, RUNWAY_STEP)
    gate_threshold(report, probe, FRAME)
    gate_roof(report, tower)
    here = Path(__file__).resolve()
    files = (here, here.with_name("cab_cut.py"), REPO / "scenery" / "KLAX" / "manifest.json")
    gate_words(report, model, {*MATERIALS, *MONITORS, *SCREEN_PICTURES}, out / NAMES, files)
    report.write(out / "cab_measures.json")
    return report


# ================================================================ stills (brief, "Stills")
LOW_SUN = views.turn_of(255, AXIS), 6
VIEWS = {
    "01_opens_day": seen(FRAME, 102, -4, 60),
    "01_opens_low": seen(FRAME, 102, -4, 60, light=LOW_SUN),
    "01_opens_night": seen(FRAME, 102, -4, 60, night=True),
    "01b_north_day": seen(FRAME, 353, -4, 60),
    "01b_north_night": seen(FRAME, 353, -4, 60, night=True),
    "01c_south_day": seen(FRAME, 173, -4, 60),
    "02_desk_day": seen(FRAME, 173, -27, 60),
    "02_desk_night": seen(FRAME, 173, -27, 60, night=True),
    "06_chair": close(FRAME, (1.05, -3.30, 1.26), (0.10, -2.43, 0.5), 55, (1000, 1000)),
    "07_east_desk": close(FRAME, (2.60, -0.30, 1.62), (4.00, -0.45, 1.12), 75),
    "08_corner_038": close(FRAME, (2.05, 2.05, 1.62), (3.05, 3.00, 1.12), 75),
    "09_kitchen": close(FRAME, (-1.45, 0.75, 1.62), (-2.70, 1.35, 1.10), 75),
    "09b_stair": close(FRAME, (-2.60, 2.90, 1.76), (-4.25, 1.40, 0.0), 80),
    "09c_stair_head": close(FRAME, (-4.30, -0.20, 2.30), (-4.30, 1.70, -0.05), 80),
    "10_south_desk": close(FRAME, (0.40, -2.60, 1.62), (0.60, -3.95, 1.12), 75),
    "10b_counter": close(FRAME, (-1.65, -0.40, 1.62), (-3.00, -0.55, 1.12), 75),
    "12_plan": from_eye(FRAME) | {"eye": (0, 0, 2.7), "yaw": 0, "pitch": -90, "flat": 11.0, "size": (2000, 2000)},
}
VIEWS |= {f"03_turn_{(83 + 30 * k) % 360:03d}": seen(FRAME, 83 + 30 * k, -12, 62, (1200, 800)) for k in range(12)}
VIEWS |= {f"04_down_{b:03d}": seen(FRAME, b, -50, 80, (1200, 900)) for b in (0, 90, 180, 270)}
VIEWS |= {f"05_up_{b:03d}": seen(FRAME, b, 28, 80, (1200, 900)) for b in (60, 240)}
VIEWS |= {f"11_outside_{b:03d}": outside(FRAME, b, 40.0, EYE) for b in (20, 110, 200, 290)}
VIEWS |= {f"11_outside_{b:03d}_night": outside(FRAME, b, 40.0, EYE, night=True) for b in (20, 200)}
VIEWS |= {"11_outside_far": outside(FRAME, 173, 300.0, 50.0 - CARPET_HEIGHT)}
# Every screen from half a metre before it, and its back from beside and above it.
NEAR = {name.removeprefix("monitor_"): monitor_place(FRAME, MONITORS, name) for name in MONITORS}
NEAR |= {f"voice_{k:02d}": place for k, place in enumerate(voice_places())} | {"clock": facing(FRAME, CLOCK[0], *CLOCK[1])}
NEAR |= {f"{name}_{k}": facing(FRAME, row[0], *row[1]) for name, rows in (("wind", WINDS), ("range", RANGES)) for k, row in enumerate(rows)}
VIEWS |= {f"14_near_{name}": close(FRAME, at.world((0.0, 0.55, 0.0)), at.point, 68, (640, 480)) for name, at in NEAR.items()}
FROM_BEHIND = {name: facing(FRAME, at.point, bearing_of(at)) for name, at in NEAR.items()}
VIEWS |= {f"14_back_{name}": close(FRAME, at.world((0.26, -0.42, 0.24)), at.world((0, 0, -0.06)), 72, (640, 480)) for name, at in FROM_BEHIND.items()}


def over_desk(row, far=(0.34, 0.36)):
    """A look down at a thing on its desk from its reader's side: far holds how far before and over it the eye is."""
    (x, y), bearing = row[:2]
    level = facing(FRAME, (x, y, 1.14 if math.hypot(x, y) < 2.5 else 0.97), bearing)
    return close(FRAME, level.world((0.0, *far)), level.point, 62, (640, 480))


def before_wall(place, spot, far, wide=62):
    """A look square at a spot, right and up, of a thing on a wall."""
    x, z = spot
    return close(FRAME, place.world((x, far, z)), place.world((x, 0.0, z)), wide, (640, 480))


# Everything else that is built anew, from about half a metre.
ON_DESKS = {
    "radar_keys": RADAR_KEYBOARDS,
    "surface_keys": SURFACE_KEYBOARDS,
    "pad": BALL_PADS,
    "keys": (*COMPUTER_KEYBOARDS, BLUE_KEYBOARD, WHITE_KEYBOARD),
    "mouse": (*MICE, BALL_MOUSE),
    "small": (CLIPBOARD, (PAPERS[1][1], 304.3), (CUP[0], 353.3), TAPE, STAPLER, WRITING_PAD, (DESK_LAMP, 83.3)),
}
VIEWS |= {f"15_{name}_{k}": over_desk(row) for name, rows in ON_DESKS.items() for k, row in enumerate(rows)}
MACHINES = {"printer_0": PRINTERS[0], "printer_1": PRINTERS[1], "rack": RACK, "toaster": TOASTER, "coffee": COFFEE, "case": CASE}
VIEWS |= {f"15_{name}": over_desk(row, (0.50, 0.30)) for name, row in MACHINES.items()}
SHEARS = [facing(FRAME, middle, *looks) for middle, looks in WINDSHEARS]  # before the second stands a strip screen, so one looks past it
VIEWS |= {f"15_shear_{k}": close(FRAME, at.world((0.36 * k, 0.5, 0.22 * k)), at.world((0, 0, -0.05)), 62, (640, 480)) for k, at in enumerate(SHEARS)}
VIEWS |= {"15_lamp_head": close(FRAME, (-2.60, -1.10, 1.30), (-2.98, -1.38, 1.10), 50, (640, 480))}
VIEWS |= {"15_surface_block": close(FRAME, (-1.05, -4.00, 1.12), (-0.70, -4.32, 0.93), 62, (640, 480))}
WALLS = {"microwave": (MICROWAVE_PLACE, (0.0, 0.2), 0.75), "switches": (SWITCHES, (0.0, 0.0), 0.50), "soap": (SOAP, (0.0, 0.05), 0.50)}
WALLS |= {"alarm": (FIRE_ALARM, (0.0, 0.0), 0.50)}
VIEWS |= {f"15_{name}": before_wall(facing(FRAME, *place), spot, far) for name, (place, spot, far) in WALLS.items()}
BAYS = [on_wall(side, out, left, z) for side, out, left, z, _ in JACKS]
VIEWS |= {f"15_jacks_{k}": before_wall(place, (-0.05, 0.03), 0.50, 80) for k, place in enumerate(BAYS)}
CUPBOARD_PLACES = [on_wall(side, out, left, z) for side, out, z, cupboards in CUPBOARDS for left, _ in cupboards]
VIEWS |= {f"15_doors_{k:02d}": before_wall(place, (-0.69, 0.36), 0.75, 85) for k, place in enumerate(CUPBOARD_PLACES)}
LAMP_SPOTS = {f"15_lamp_{k:02d}": LAMPS[k][:3] for k in range(0, len(LAMPS), 6)}
VIEWS |= {name: close(FRAME, (x * 0.88, y * 0.88, z - 0.35), (x, y, z + 0.10), 50, (640, 480)) for name, (x, y, z) in LAMP_SPOTS.items()}


def shade(groups, others):
    """All groups as one, the room first, and its corner shading. The room is shaded as if the groups in FLAT_THINGS were not there.

    A corner of the room that a plate covers is dark, and would draw a wedge from under its edge. others are the corners of the monitors.
    """
    room, rest = groups["room"], {name: soup for name, soup in groups.items() if name != "room"}
    about = [soup.corners for name, soup in rest.items() if name not in FLAT_THINGS]
    shading = {"room": corner_shading(room, np.concatenate([*about, others]), tuple(MONITORS))}
    every = join(rest.values())
    shading["rest"] = corner_shading(every, np.concatenate([room.corners, others]), tuple(MONITORS))
    return join([room, every]), np.concatenate([shading["room"], shading["rest"]])


def export(groups, monitors, photos, path):
    """Writes finished triangles as one shaded mesh, and the picture of each monitor as a mesh of its own."""
    views.clear_scene()
    images = draw_images(photos)
    others = join(monitors.values()).corners if monitors else np.zeros((0, 3, 3))
    made = [to_object("cab", *shade(groups, others), images, PAINTWORK)]
    made += [to_object(name, soup, np.ones((len(soup), 3)), images, PAINTWORK) for name, soup in monitors.items()]
    glb.export(made, path)
    glb.slim(path, plain=("cab_plain", "cab_metal"))


def make(wanted, out):
    """Builds the cab from what cab_cut.py left, wrong on purpose where a gate is to be proved, and exports it, then the room without devices."""
    views.clear_scene()
    groups, monitors = build(Cut(out / "cab-cut.npz", paint_of), wanted.leave_out_sill_side)
    if wanted.leave_out_a_lamp:
        lamps = groups["lamps"]
        groups["lamps"] = lamps.only(slice(len(lamps) // len(LAMPS), None))
    if wanted.one_door_too_many:
        groups["louvred doors"] = join([groups["louvred doors"], one_door_too_many()])
    if wanted.share_a_monitor_material:
        one, two = list(monitors)[:2]
        monitors[one].material = monitors[two].material
    count = {name: len(soup) for name, soup in groups.items()} | {"monitors": sum(map(len, monitors.values()))}
    (out / "cab_groups.json").write_text(json.dumps(count, indent=1), encoding="utf-8")
    cab, photos = join(groups.values()), dict(np.load(out / "cab-photos.npz"))
    if wanted.one_bright_pixel:
        photos[str(WIND_PHOTO)] = photos[str(WIND_PHOTO)].astype(float)
        photos[str(WIND_PHOTO)][0, 0] = 270.0  # of 255, which stands for the lightest that is allowed
    paints = sorted(set(cab.paint[np.isin(cab.material, ("cab_plain", "cab_metal"))].tolist()))
    (out / "cab_paints.json").write_text(json.dumps(paints), encoding="utf-8")
    export({name: groups[name] for name in ("room", "sill", "ceiling")}, {}, photos, out / "cab-bare.glb")
    export(groups, monitors, photos, out / "cab.glb")


def raise_a_monitor(name, metres):
    """Puts one monitor higher in the table that everything about it reads."""
    (x, y, z), *more = MONITORS[name]
    MONITORS[name] = ((x, y, z + metres), *more)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--views", default="")
    parser.add_argument("--tower", type=Path, default=REPO / "scenery" / "KLAX" / "tower.glb", help="our tower, with its second glass for the stills")
    parser.add_argument("--install", action="store_true", help="also copy the GLB into the mod folder and put its entry in manifest.json")
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLB already in --out")
    parser.add_argument("--draft", action="store_true", help="end well though a gate fails")
    parser.add_argument("--leave-out-sill-side", action="store_true", help="only to prove the gate that nothing is open downward: it must then fail")
    parser.add_argument("--share-a-monitor-material", action="store_true", help="only to prove the gate of the monitors: it must then fail")
    parser.add_argument("--leave-out-a-lamp", action="store_true", help="only to prove the gate that counts the things: it must then fail")
    parser.add_argument("--one-door-too-many", action="store_true", help="only to prove the gate of the budgets: it must then fail")
    parser.add_argument("--one-bright-pixel", action="store_true", help="only to prove the gate of the light: it must then fail")
    parser.add_argument("--raise-a-stacked-screen", action="store_true", help="only to prove the gates of the free view: they must then fail")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    out = wanted.out.resolve()
    path = out / "cab.glb"
    if wanted.raise_a_stacked_screen:
        raise_a_monitor("monitor_085_flow", 0.3)
    if not wanted.no_build:
        make(wanted, out)
    report = measure_cab(path, out, wanted.tower.resolve())
    if wanted.views:
        render(path, out, wanted.views.split(","), Stage(FRAME, wanted.tower.resolve(), AXIS, tuple(MONITORS), VIEWS))
    if wanted.install:
        if report.failed:
            raise SystemExit("not installed: a gate failed")
        install(path, report, MOD, FRAME)
        report.write(out / "cab_measures.json")
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
