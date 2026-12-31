"""Builds KSJC's tower cab from what cab_cut.py left of DN's: tower cab by DN, cut, repainted and fitted into the measured tower.

Run it through scripts/scenery/blender-job.ps1, after cab_cut.py has written cab-cut.npz to the same --out, and with cab-names.txt laid beside it.
The numbers are the brief's, docs/modelling/briefs/ksjc-cab.md: D is measured on DN's file, T is our tower's, C is chosen there.
Cab coordinates are metres, Z up from the carpet, with the origin on the tower's axis and +X on compass bearing 4.

Built here: room, sill with its shelf, ceiling, chairs, and every device in the tables below, with what it stands on. All else is DN's, cut and in
plain paints. Every screen and tile is drawn, and so are three panels; the other panels carry the kept photos of cab-photos.npz.
"""

import argparse
import json
import math
import sys
from dataclasses import replace
from pathlib import Path

import numpy as np
from mathutils.geometry import convex_hull_2d

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
from common import glb, measure, textures, views
from common.cab_devices import (
    BALL,
    BALL_HIGH,
    BALL_PLATE,
    BALL_PLATE_WIDE,
    HUMP_BACK,
    IN_PICTURES,
    KEY_PLATE,
    KEY_PLATE_WIDE,
    KEY_ROWS,
    LAMP_BODY,
    OFFICE_DEPTHS,
    OFFICE_INNER,
    OFFICE_OUTER,
    RADAR_DEPTHS,
    RADAR_OUTER,
    RADAR_PANEL_PAINT,
    SEAT_TOP,
    WIDE_KEYS,
    WIDE_ROW,
    Chair,
    DevicePaints,
    Front,
    KeyPicture,
    Microwave,
    OfficeShape,
    ball_and_dial,
    block_under,
    build_chairs,
    build_flight_keyboard,
    build_keyboards_and_mice,
    build_lamps,
    build_microwave,
    build_office_monitors,
    build_printer,
    build_radio,
    chair_collars,
    foot_of,
    framed,
    panel,
    radar_keys,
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
    outside,
    render,
    seen,
    write_images,
)
from common.cab_parts import (
    CARPET_GRID,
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
    pegs,
    plain,
    ray,
    sill_ring,
    split_triangle,
    to_hex,
    to_object,
    without_crumbs,
)
from common.cab_screens import (
    STROKES,
    LandingPaints,
    LandingPanel,
    Sheet,
    Sheets,
    TilePaints,
    build_monitor,
    draw_all,
    draw_clearance,
    draw_flow,
    draw_info,
    draw_landing,
    draw_lights,
    draw_pictures,
    draw_radar,
    draw_screens,
    draw_tiles,
    draw_visual_range,
    monitor_place,
    picture_place,
)
from common.mesh import normalised

# ================================================================ place
AXIS = 4.0  # bearing of +X (C; D: DN's sides lie within 0.35 degrees of right angles to it)
EYE = 1.76  # 25.76 m above the ground (T)
CARPET_HEIGHT = 24.0  # above the tower's ground (C)
TOWER_AXIS = 94.0  # bearing of the tower model's own +X (T)
# Bearings of the middles of our tower's sides, long and short in turn, and how much farther from the axis than the first each stands (T).
SIDES, FARTHER = tuple(range(4, 360, 45)), (0.0, 0.43) * 4
FRAME = Frame(AXIS, (0, 0, EYE), CARPET_HEIGHT, SIDES, FARTHER)

# ================================================================ the mod folder (brief, "Place")
VERSION, OTHERS_VERSION = "1.3.1", "1.2.0"  # with the cab, and what the newest of the other scripts gives
AUTHOR = "TowerCab 3D. Tower cab by DN"
ENTRY = {
    "id": "cab",
    "role": "cab",
    "author": "DN",
    "modelFile": "cab.glb",
    "scale": 1,
    "position": {"lat": 37.3596745, "lon": -121.9316757, "height": CARPET_HEIGHT, "rotation": AXIS},
}
MOD = Mod(REPO / "scenery" / "KSJC", "KSJC", ENTRY, VERSION, OTHERS_VERSION, AUTHOR, camera_height=21.5)

# ================================================================ our tower round it (T)
GLASS = Glass(foot=(0.90, 3.90), lean=0.24, head=3.40)
WALL_FOOT, WALL_CLEAR = -0.60, 0.01  # the wall under the glass leans as the glass does, from this height up; metres the cab keeps from it

# ================================================================ the new sill and ceiling (brief, "Refitting")
# The sill's section: metres from the axis to a long side and to a short one, and the height. Its top is the shelf round DN's room.
BEVEL = 0.005  # of its inner top edge
SILL = (
    (3.10, 3.52, 0.74),
    (3.845, 4.275, 0.74),
    (3.885, 4.315, 0.92),
    (3.10, 3.52, 0.92),
)
SILL_EDGE = 2  # which of these is its outer edge, close to our glass
CEILING, STRIP_FOOT = (4.25, 4.68, 3.60), (4.48, 4.91, 3.40)  # the edge of the ceiling, and where the strip that falls from it ends
TOP = 3.65  # nothing of the cab is higher
ROOM = Room(wall=GLASS.foot[1] - WALL_CLEAR, sill=(SILL[SILL_EDGE][2], SILL[SILL_EDGE][0]), ceiling=CEILING[2], top=TOP)
HANGERS = ((-1.160, -0.66), (0.020, 0.4965), (0.040, -1.903), (1.1935, -0.70))  # two to each rail of the lamps, on its middle (D)
HANGER, HANGER_FOOT = 0.010, 3.585  # half as wide as one is (C), and its foot, inside the rail (D)
CORD, CORD_THICK, CORD_SIDES = (0.845, -2.70, 3.32), 0.010, 6  # of the light gun: its foot; up to the ceiling

# ================================================================ what the eye sees (brief, gates 5 to 8 and 10)
OPENINGS = Openings(
    down=12.4, down_beside=19.6, free=(-6.5, 17.6), up=20.4, lowest=2.90, beside=((1.5, 0), (-1.5, 0), (0, 1.5), (0, -1.5)), bearings=((0, 359),)
)
LONG_BARE, SHORT_BARE = (4, 6), (5,)  # sides without furniture in their middle, by their number in SIDES
LONG_FREE, SHORT_FREE = 12.2, 11.0  # how far down one sees over the sill there, degrees
CORNER_BARE, CORNER_FREE = 218.0, 10.8  # and on this bearing, beside the middle of a short side
FRONT_94 = 2.515  # metres from the axis to the fronts under the desk on bearing 94 (D)

# ================================================================ holes in DN's room (D)
# Upright walls that look into the room: two ends in the plan, foot and head, paint. Behind the kitchen he has only the outer side of one, and
# beside the stair's landing a doorway leads out of our tower.
INNER_WALLS = (
    ((-2.11, 3.10), (0.13, 3.10), (0.0, 0.76), "#8A8D8F"),
    ((-3.108, 1.12), (-3.108, 1.745), (-0.565, 0.23), "#BBBCBA"),
)
# The cupboard door in the wall of the stair, which DN has only on a photo of that wall: middle, bearing, half as wide and high; how thick it is,
# the gap round its leaf (how far in, how wide), and its lock: right, up, radius, height.
WALL_DOOR, WALL_DOOR_THICK = ((-2.4715, 1.742, 0.615), 94.0, (0.1545, 0.250)), 0.004
WALL_DOOR_GAP, WALL_DOOR_LOCK = (0.013, 0.003), (-0.111, 0.002, 0.012, 0.010)
STAIR_BOTTOM = ((-3.115, -0.345), (-2.335, -0.10), -1.195)  # two corners, and the height, just under the lowest tread

# ================================================================ the chairs: middle of the foot ring, turn anticlockwise from CHAIR's, floor (D)
CHAIRS = ((0.3190, 1.9827, -120.0, 0.0), (1.0227, -0.6392, 0.0, 0.0), (-0.8133, -1.0004, -60.0, 0.0))
FOOT_RING_BOX = (0.511, 0.511, 0.022, 0.233)  # its length, breadth and height, and the height of its middle
# For the shading the long edges of fronts and shelves are halved, and those of the taller walls of the stair and of the supervisor's desk.
# Metres: up to which height, how far out (C).
LONG_FRONTS, LONG_WALLS = (0.80, 2.90), (1.12, 3.30)
CASE_Z, CASE_EDGE = (0.920, 1.240), 0.14  # between which heights the sloped cases lie, and how long an edge of theirs may be, for the same (C)
# The fronts of the cases, the white walls of the stair and the desk tops are cut along a square grid of these sizes in place of the author's fans of
# long triangles; so is every plane of theirs from so many square metres on, whose faces lie so near to it and so square (C).
FRONT_GRID, PLANE_GRID, PLANE_LEAST, PLANE_OFF, PLANE_SQUARE = 0.07, 0.25, 0.10, 0.0006, 0.99995
NEEDLE = 5e-5  # metres: a narrower triangle draws nothing, and Blender loses its normals on the way out (C)

# ================================================================ triangles (brief): budget of each group, and what it is cut to
BUDGET = {
    "chairs": 27_900,
    "consoles": 18_000,
    "voice panels": 1_800,
    "radar monitors": 3_000,
    "office monitors": 2_700,
    "flat screens": 900,
    "radar keyboards": 3_150,
    "flight data keyboard": 1_300,
    "red telephone": 4_000,
    "coffee machine": 2_500,
    "microwave": 300,
    "copier": 600,
    "keyboards and mice": 600,
    "knob units": 2_400,
    "emergency radio": 500,
    "strip printer": 500,
    "time stamp": 540,
    "thermostat": 60,
    "extinguisher": 900,
    "binders": 1_600,
    "jack panels": 1_600,
    "light gun": 150,
    "cupboards": 3_000,
    "room": 11_000,
    "lamps": 1_500,
    "ceiling": 100,
    "sill": 200,
    "monitors": 24,
}
LIMITS = Limits(triangles=145_000, bytes=8_500_000, materials=19, images=10, pixels=1024, budget=BUDGET, reserve={})
CUT_TO = {  # each one thing
    "chairs": 7_290,  # seat and back count with the number they had before they were rounded
    "red telephone": 4_000,
    "coffee machine": 2_500,
    "keyboards and mice": 600,
    "extinguisher": 900,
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
MONITOR_MATERIAL = ("#14191C", 0.80)
WHITE, DARK, METAL, SCREEN = "#E4E5E3", "#2A2C2E", "#9A9C9E", "#14191C"
CONSOLE, HOUSING, CUPBOARD, BLACK = "#6A6C6E", "#838486", "#8A8D8F", "#232426"
STAIR, FRONT, CREAM, ORANGE, POT = "#BBBCBA", "#5F6C93", "#CFC6B2", "#C8622A", "#2A3338"
CARPET, DESK_TOP, CEILING_PAINT, SILL_PAINT = "#2C3338", "#76797B", "#434547", "#5A5D60"
# White paper takes a darker paint in these boxes, or it outshines all else in the first view (C): the shelf of binders, and the leaves in the trough.
PAPER, PAPERS = "#949593", (((1.70, 1.65, 0.440), (2.80, 2.85, 0.740)), ((1.60, 1.40, 0.799), (3.00, 3.05, 0.801)))
COPIER, COPIER_WHITES = "#969795", ("#FFFFF8", "#FFFFFF")  # the copier's body, for the same reason, and what his file stores for it
CUSHION = "#7A9CB4"
FOOT_RING = ("#E1E1E1", "#F6FCFC")  # DN's two paints of a chair's foot ring
PLAIN = {  # DN's own plain paints by the hex his file stores (brief)
    "#686868": CONSOLE,
    "#B2B6B8": CUPBOARD,
    "#838383": HOUSING,
    "#FFFFFF": WHITE,
    "#000000": BLACK,
    "#8FBDDB": CUSHION,
    "#5656B1": "#4A4F86",
    "#FF0000": "#A5292B",
    "#F0DDC0": CREAM,
}
DOOR, SLIT, LOUVRE = "#8F9498", "#4A4D4F", "#72797B"  # the last only marks the louvres' faces: their colour is their picture's
CLEAR = {"coffee machine": POT, "red telephone": WHITE}  # what stands for the see-through things that are built opaque
CHAIR = Chair(member=1, middle=CHAIRS[1][:2], faces=27.5, cushion=CUSHION, post=HOUSING, most=CUT_TO["chairs"])
DEVICE_PAINTS = DevicePaints(
    console=CONSOLE, housing=HOUSING, white=WHITE, dark=DARK, black=BLACK, metal=METAL, screen=SCREEN, orange=ORANGE
)
SCREW, RED, LAMP_GREEN = "#9EA3A6", "#A5292B", "#3C9A44"
CHROMA_MOST, LIGHT_LEAST, LIGHT_MOST = 40.0, 25.0, 85.0  # what any other of his paints is held to (brief)
PINK_CHROMA = 30.0  # and the two pink units, or they draw the eye before the screens (brief)
PINK = held(textures.to_linear(textures.rgb("#EF4F85")), PINK_CHROMA, (LIGHT_LEAST, LIGHT_MOST))
PICTURES = (  # first and last number of his pictures, and what stands for them: material and paint (brief, "Pictures")
    (1, 3, "cab_metal", METAL),
    (4, 7, "cab_metal", METAL),
    (8, 90, "cab_plain", "#D8D5C8"),  # single keycaps, as 481 to 819
    (91, 95, "cab_plain", BLACK),
    (96, 96, "cab_plain", WHITE),  # a maker's plate, as 457, 471 and 832: blank, in the paint of what it lies on
    (97, 99, "cab_plain", "#9EA3A6"),
    (100, 100, "cab_plain", DARK),
    (102, 102, "cab_metal", METAL),
    (103, 106, "cab_plain", "#24408A"),
    (107, 123, "cab_plain", ORANGE),
    (124, 127, "cab_plain", "#17181A"),
    (130, 130, "cab_plain", PAPER),  # a maker's plate let into the back of a binder: left out it would leave a hole
    (131, 131, "cab_plain", "#17181A"),
    (132, 145, "cab_plain", "#3A464E"),
    (146, 156, "cab_plain", DARK),
    (157, 157, "cab_plain", "#1B1C1E"),
    (158, 161, "cab_plain", DARK),
    (162, 162, "cab_plain", "#9EA3A6"),
    (163, 163, "cab_plain", CREAM),
    (164, 167, "cab_plain", "#9EA3A6"),
    (168, 168, "cab_plain", "#0D0E10"),
    (169, 169, "cab_plain", "#9EA3A6"),
    (170, 170, "cab_plain", SCREEN),
    (171, 321, "cab_plain", "#828C8A"),
    (322, 322, "cab_plain", SCREEN),
    (323, 324, "cab_plain", "#1B1C1E"),  # the bars of keys under the information screens; the keys are built: KEY_BARS
    (325, 326, "cab_plain", SCREEN),
    (327, 327, "cab_plain", "#9EA3A6"),  # a kitchen timer
    (328, 328, "cab_plain", "#D9DAD8"),
    (329, 329, "cab_plain", "#455F93"),
    (331, 331, "cab_plain", FRONT),
    (333, 333, "cab_plain", DARK),
    (334, 339, "cab_plain", "#D9DAD8"),
    (340, 340, "carpet", CARPET),
    (341, 341, "cab_plain", SCREEN),
    (342, 372, "cab_plain", DARK),
    (373, 373, "cab_plain", SCREEN),
    (374, 445, "cab_plain", DARK),
    (446, 452, "cab_plain", SCREEN),
    (453, 456, "cab_plain", BLACK),
    (457, 457, "cab_metal", METAL),
    (458, 458, "cab_plain", WHITE),
    (459, 463, "cab_metal", METAL),
    (464, 470, "cab_plain", ORANGE),
    (471, 471, "cab_plain", CONSOLE),
    (472, 472, "cab_plain", DARK),
    (473, 473, "cab_plain", BLACK),
    (475, 475, "cab_plain", SCREEN),
    (476, 476, "laminate", DESK_TOP),
    (477, 477, "cab_plain", STAIR),
    (478, 478, "cab_plain", SCREEN),
    (479, 479, "cab_plain", "#0A0C14"),
    (480, 480, "cab_plain", HOUSING),
    (481, 819, "cab_plain", "#D8D5C8"),
    (820, 821, "cab_plain", FRONT),
    (822, 822, "cab_plain", SCREEN),
    (823, 823, "cab_plain", "#D9DAD8"),
    (824, 824, "cab_plain", DARK),
    (825, 825, "pictures", LOUVRE),
    (826, 826, "cab_plain", "#17191B"),
    (827, 827, "cab_plain", STAIR),
    (828, 832, "cab_plain", DARK),
)
# ================================================================ the monitors (brief, "Monitors"; D)
# Middle; wide and high; the bearing it faces and how far it leans back, degrees.
MONITORS = {
    "monitor_002_radar": ((2.6211, 0.0941, 1.1886), (0.3981, 0.3329), (186.5, 15.0)),
    "monitor_032_info": ((2.6634, -1.3952, 1.1211), (0.2950, 0.2298), (185.7, 31.2)),
    "monitor_044_radar": ((2.4243, -2.0246, 1.1750), (0.3981, 0.3329), (233.9, 15.0)),
    "monitor_080_radar": ((0.6872, -2.7518, 1.1432), (0.3981, 0.3329), (271.6, 15.0)),
    "monitor_098_radar": ((-0.2050, -2.7518, 1.1432), (0.3981, 0.3329), (271.6, 15.0)),
    "monitor_119_info": ((-1.2042, -2.5391, 1.1936), (0.2925, 0.2267), (287.3, 2.3)),
    "monitor_128_clearance": ((-1.6086, -2.3521, 1.1723), (0.3267, 0.2620), (308.8, -1.0)),
    "monitor_137_radar": ((-2.0015, -2.1541, 1.1407), (0.4171, 0.3392), (321.6, 15.0)),
    "monitor_151_flow": ((-2.5903, -1.6801, 1.1462), (0.3307, 0.2768), (324.7, 0.0)),
    "monitor_201_lights": ((-1.8884, 0.5681, 1.0560), (0.3119, 0.2583), (359.7, 13.8)),
    "monitor_261_flow": ((-0.6025, 2.6773, 1.1473), (0.3307, 0.2768), (89.7, 0.0)),
    "monitor_301_flow": ((1.3896, 2.6780, 1.1473), (0.3307, 0.2768), (124.0, 0.0)),
}
FREE_ONE = "monitor_098_radar"  # nothing stands before it as seen from the eye
TILES = {"carpet": (1.0, 1.0), "laminate": (0.5, 0.5), "ceiling": (0.61, 0.61)}  # metres a picture covers, across and along
PICTURED = (*TILES, "pictures")  # their colour is their picture's, so their vertex colour holds the shading alone
PAINTWORK = Paintwork(MATERIALS, MONITOR_MATERIAL, tuple(MONITORS), PICTURED)
DEEP_RADARS = ("monitor_002_radar", "monitor_044_radar", "monitor_080_radar", "monitor_098_radar")
OFFICE = {name: MONITORS[name] for name in MONITORS if name.endswith("_flow")}
OFFICE_SHAPE = OfficeShape(OFFICE_OUTER, OFFICE_INNER, neck=0.233)  # neck: how far under the middle of the screen their feet end (D)
# The author's flat screens: two corners of the box that closes the back of each, right, forward and up of its middle, inside his housing (D).
FLAT_BACKS = {
    "monitor_032_info": ((-0.180, -0.062, -0.133), (0.180, -0.004, 0.148)),
    "monitor_119_info": ((-0.180, -0.062, -0.133), (0.180, -0.004, 0.148)),
    "monitor_128_clearance": ((-0.194, -0.0235, -0.183), (0.193, -0.004, 0.160)),
    "monitor_137_radar": ((-0.205, -0.060, -0.168), (0.205, -0.004, 0.168)),
    "monitor_201_lights": ((-0.184, -0.0315, -0.177), (0.186, -0.004, 0.158)),
}

# The bars of keys under the two information screens: the number of the picture DN laid on each, and the keys, from the left and the foot of the bar,
# 0 to 1 (D); how many metres a side one has, and its paint.
KEY_BARS = {"monitor_032_info": 323, "monitor_119_info": 324}
BAR_KEYS = ((0.09, 0.47), (0.30, 0.71), (0.30, 0.27), (0.51, 0.71), (0.71, 0.72), (0.71, 0.28), (0.91, 0.74), (0.91, 0.30))
BAR_KEY, BAR_KEY_PAINT = (0.0105, 0.0075), "#8F9498"
# The computer case on bearing 330: a point of its front, the bearing it looks to, and the heights, half width and half height of its slits (C).
CASE_FRONT, CASE_SLITS, CASE_SLIT = ((2.5585, 1.5540), 78.9), (1.090, 1.112, 1.134, 1.156), (0.034, 0.0035, "#0E0F10")
# Door joints under the desk that broke into dashes, one behind the panel beside it and one in the plane of the wall behind the doors: the middle of
# each and the bearing it looks to (D); half the width of a joint, and the heights of its foot and head (D).
JOINTS, JOINT_HALF, JOINT_Z = (((2.6217, 1.5501), 144.5), ((0.4718, -2.5146), 274.0)), 0.0018, (0.0762, 0.8391)

# ================================================================ what the devices stand on: the desk and the trough behind it (D)
DESK, TROUGH = 0.9144, 0.7620
RADAR_FOOT, RADAR_FOOT_HEAD = (0.090, 0.035), (-0.055, -0.225)  # half sizes of a radar monitor's block, and where it ends inside it (C)
VOICE_FOOT = ((-0.055, -0.127), (0.060, 0.030))  # where the foot of a voice panel ends inside it, and its half sizes (C)
FLAT_FEET = {  # where the foot of a flat screen ends inside it, forward and up; its half sizes; the height it stands on (C)
    "monitor_032_info": ((-0.040, -0.120), RADAR_FOOT, TROUGH),
    "monitor_119_info": ((-0.040, -0.120), (0.070, 0.030), TROUGH),
    "monitor_128_clearance": ((-0.012, -0.170), (0.045, 0.008), DESK),
    "monitor_137_radar": ((-0.040, -0.150), RADAR_FOOT, TROUGH),
}
# Upright blocks: middle, half sizes, heights of foot and head, the bearing it looks to (C). The plate under the clearance screen, the plinth round
# the lights screen, whose edge DN sank into the desk, and the block under the computer case where it hangs over the trough.
BLOCKS = {
    "flat screens": (
        ((-1.6086, -2.3521), (0.095, 0.055), (DESK, DESK + 0.012), 308.8),
        ((-1.8630, 0.5681), (0.190, 0.050), (DESK, DESK + 0.013), 359.7),
    ),
    "cupboards": (((2.5830, 1.6000), (0.050, 0.018), (TROUGH, 0.9120), 168.9),),
}

# The author's things that stand off what carries them: two corners of the box that holds one, and how it moves (D). The copier and the binders of the
# right shelf are let down, the handles of two doors go against them.
MOVED = (
    ((1.940, 2.040, 0.910), (2.370, 2.480, 1.300), (0.0, 0.0, -0.0026)),
    ((2.255, 1.670, 0.450), (2.750, 2.170, 0.740), (0.0, 0.0, -0.0075)),
    ((2.070, 2.150, 0.300), (2.115, 2.190, 0.435), (0.0030, 0.0030, 0.0)),
    ((2.120, 2.065, 0.300), (2.165, 2.105, 0.435), (0.0119, 0.0119, 0.0)),
)
SCRAPS = (((-1.870, 0.770, 0.990), (-1.845, 0.795, 1.020)),)  # what hangs free on nothing and goes
# Where a maker's plate lay in the frames of the two information screens: the hole it left, right and up of the middle, and how far forward (D).
PLATE_HOLES, PLATE_HOLE_BEFORE = {
    "monitor_032_info": (-0.1700, 0.1418, -0.1208, 0.1584),
    "monitor_119_info": (-0.1723, 0.1397, -0.1233, 0.1557),
}, 0.0037

# ================================================================ the fronts of the sloped cases (D): outward normal, distance from the axis
CASES = {
    "east": ((-0.4904, 0.0, 0.8715), -0.4319),  # both on that side
    "corner left": ((-0.3338, 0.3461, 0.8768), -0.5952),
    "corner middle": ((-0.1778, 0.4821, 0.8579), -0.6809),
    "corner right": ((0.0, 0.4904, 0.8715), -0.4440),
    "south": ((0.0, 0.4844, 0.8749), -0.4044),
    "west": ((0.5005, 0.0, 0.8657), -0.4743),
    "supervisor": ((0.4844, 0.0, 0.8749), 0.0259),
}
FRONTS = (  # which case's front lies between which two corners of the plan
    ("east", (2.54, 0.34), (3.07, 0.95)),
    ("east", (2.54, -1.20), (3.07, -0.36)),
    ("corner left", (1.69, -2.84), (2.34, -2.19)),
    ("corner middle", (1.36, -3.09), (2.08, -2.44)),
    ("corner right", (0.96, -3.09), (1.40, -2.57)),
    ("south", (-1.15, -3.06), (-0.48, -2.52)),
    ("west", (-3.08, -1.55), (-2.56, -0.69)),
    ("supervisor", (-2.17, -0.42), (-1.64, 0.36)),
)
FRONT_OFF, FRONT_SQUARE = 0.004, 0.9995  # metres a corner of a front may lie off its plane, and how square to its normal a face of it is
OVER_FRONT, PLATE_FOOT = 0.004, -0.005  # metres a panel's face lies before its case, and its back behind its face

# ================================================================ voice panels (D), about the middle of the screen: right, up
VOICE_OUTER, VOICE_PLATE, VOICE_HOLE = (-0.155, -0.1395, 0.150, 0.136), (-0.1326, -0.118, 0.1313, 0.1176), (-0.095, -0.073, 0.095, 0.073)
VOICE_DEPTHS, VOICE_LESS = (-0.1055, -0.012, 0.003), 0.002  # back, the rim's back, the front; the housing is so much smaller than the rim
VOICE_SCREWS = ((-0.1412, -0.094), (0.1385, -0.099), (-0.1412, 0.107), (0.1385, 0.110))
VOICE_SLITS, VOICE_SLIT = np.linspace(-0.130, 0.125, 12), (0.012, (-0.080, -0.032))  # in the top: middles; how wide, from where to where forward
VOICE_ON_CASES, OVER_VOICE = (  # the case, X and Y; how far the screen lies before the front
    ("east", (2.714, 0.751)),
    ("east", (2.714, -0.566)),
    ("corner left", (1.996, -2.476)),
    ("corner right", (1.186, -2.786)),
    ("south", (-0.943, -2.699)),
    ("west", (-2.713, -1.364)),
    ("supervisor", (-1.774, -0.235)),
), 0.0075
VOICE_FREE = (((0.229, -2.664, 1.110), (274.0, 3.8)), ((-2.279, -1.880, 1.101), (322.0, 4.3)))  # these two stand on a foot

# ================================================================ knob plates (D): a speaker and two rows of knobs, one over or beside the other
KNOB_PLATE = (0.119, 0.1414)
KNOB_UNITS = (  # the case; X and Y of the joint between both plates; whether the speaker lies over the knobs or to their right
    ("east", (2.7245, 0.5243), "over"),
    ("east", (2.8975, -0.5320), "right"),
    ("corner left", (2.1280, -2.6100), "right"),
    ("corner right", (1.2060, -2.9685), "right"),
    ("south", (-0.7203, -2.7105), "over"),
    ("west", (-2.8920, -1.3960), "right"),
    ("supervisor", (-1.7710, -0.0230), "over"),
)
KNOB_HIGH, KNOB_SIDES = 0.0167, 12
PLATE_KNOBS = (  # right, up, radius, and how far its pointer is turned from upright, clockwise
    (-0.0260, -0.0376, 0.0127, 10.0),
    (0.0275, -0.0376, 0.0127, 20.0),
    (-0.0260, 0.0152, 0.0127, 35.0),
    (0.0275, 0.0152, 0.0127, 0.0),
    (-0.0260, 0.0460, 0.0077, 50.0),
    (0.0275, 0.0460, 0.0077, -60.0),
)
PLATE_FRAMES, PLATE_LINE = ((-0.0447, -0.0127, -0.0067, 0.0620), (0.0090, -0.0127, 0.0458, 0.0620)), 0.0014  # thin lines round pairs of knobs
SPEAKER, SPEAKER_JACKS = ((-0.0300, -0.0178), (0.0300, 0.0418)), ((-0.0285, -0.034), (0.0285, -0.034))
PLATE_SCREWS = tuple((x, y) for x in (-0.054, 0.054) for y in (-0.065, 0.065))

# ================================================================ panels with a picture (D): each lies on a case
# By the name of the picture: wide and high; raised buttons, left, foot, right and head; knobs, right, up, radius, height and paint. From the middle.
FACES = {
    "visual range": (
        (0.2370, 0.1620),
        (),
        ((-0.0948, -0.0364, 0.0064, 0.0128, BLACK), (-0.0700, -0.0558, 0.0064, 0.0128, BLACK), (-0.0670, -0.0346, 0.0048, 0.0090, SCREW)),
    ),
    "recorders": (
        (0.1172, 0.1334),
        ((-0.0071, 0.0185, 0.0072, 0.0312), (-0.0077, -0.0212, 0.0066, -0.0085)),
        (
            *((x, y, 0.0032, 0.0110, SCREW) for x, y in ((-0.0298, -0.0161), (-0.0302, 0.0251), (0.0286, 0.0251), (0.0289, -0.0146))),
            (-0.0367, -0.0503, 0.0032, 0.0110, SCREW),
            *((x, -0.0495, 0.0078, 0.0016, SCREW) for x in (0.0208, 0.0392)),
            (-0.0113, -0.0482, 0.0063, 0.0110, BLACK),
        ),
    ),
    "broadcast unit": ((0.0921, 0.1349), (), ()),
    "message unit": ((0.1978, 0.1015), (), ((0.0243, 0.0221, 0.0068, 0.0072, SCREW), (0.0245, -0.0003, 0.0068, 0.0072, SCREW))),
    "switch": ((0.0524, 0.0588), (), ()),
    "handset": ((0.0808, 0.1222), (), ()),
    "landing": ((0.2342, 0.1597), (), ((-0.0406, -0.0389, 0.0066, 0.0110, BLACK),)),
    "field panel": ((0.2778, 0.2199), (), ((0.0387, 0.0935, 0.0064, 0.0096, BLACK), (-0.0394, 0.0938, 0.0036, 0.0063, LAMP_GREEN))),
}
PANELS = (  # the picture, the case, X and Y of its middle, and how far it is rolled to the left
    ("visual range", "east", (2.7741, -0.9024), 0.0),
    ("visual range", "south", (-0.9630, -2.9187), 0.0),
    ("recorders", "west", (-2.9634, -0.7961), 0.0),
    ("broadcast unit", "west", (-2.7308, -1.0064), 0.0),
    ("message unit", "east", (2.8795, 0.7467), 0.0),
    ("message unit", "west", (-2.7154, -0.8274), 0.0),
    ("switch", "west", (-2.7315, -1.1582), 0.0),
    ("handset", "east", (2.9921, 0.8098), -90.0),
    ("handset", "east", (2.9921, 0.6351), -90.0),
    ("handset", "east", (2.9428, -1.0911), 0.0),
    ("handset", "corner middle", (1.7937, -2.6714), 0.0),
    ("handset", "corner middle", (1.7149, -2.7004), 0.0),
    ("handset", "south", (-0.5801, -2.6197), 0.0),
    ("handset", "west", (-3.0021, -1.4477), 90.0),
    ("landing", "supervisor", (-1.8046, 0.1669), 0.0),
    ("field panel", "supervisor", (-1.9895, 0.0680), 0.0),
    ("field panel", "supervisor", (-1.9895, -0.2194), 0.0),
)
# The small screen in the front of a panel: its place in the sheet, right and up of the panel's middle, wide and high (D).
SCREEN_IN = {"visual range": ("range", (0.0, 0.0259), (0.194, 0.049)), "landing": ("digits", (-0.0640, 0.0410), (0.061, 0.030))}

# ================================================================ clocks, wind displays, pink units (D)
CLOCK, CLOCK_DIGITS = (0.1900, 0.0327), ((-0.0085, 0.0), (0.103, 0.024))
CLOCK_KNOBS = (  # right, up, radius, height, paint
    (-0.0818, 0.0005, 0.0048, 0.0115, BLACK),
    (-0.0677, -0.0038, 0.0032, 0.0115, BLACK),
    (0.0535, -0.0020, 0.0032, 0.0112, BLACK),
    (0.0691, -0.0050, 0.0032, 0.0016, SCREW),
    (0.0847, -0.0050, 0.0032, 0.0016, SCREW),
    (0.0678, 0.0068, 0.0020, 0.0032, RED),
)
CLOCKS = (
    ("east", (2.8731, 0.4880)),
    ("east", (3.0038, -0.5687)),
    ("corner left", (2.2278, -2.6253)),
    ("corner right", (1.1434, -3.0486)),
    ("west", (-2.8204, -0.9440)),
)
WIND = (-0.1003, -0.0780, 0.0998, 0.0758), (-0.0787, -0.0570, 0.0783, 0.0572), (-0.0190, 0.0040, 0.0), 0.003  # as framed takes a screen
WIND_SCREEN, WIND_KNOBS = (0.157, 0.114), tuple((x, -0.0675, 0.0060, 0.0070, DARK) for x in (-0.0757, 0.0, 0.0748))
WINDS, OVER_WIND = (("east", (2.9411, -0.9415)), ("corner middle", (1.6212, -2.8764)), ("west", (-2.9570, -0.9652))), 0.019
# One stands on the south case: its middle, where it looks to, and its foot, from inside the case to inside it: forward and up, half sizes, height.
WIND_ON_TOP = (-0.701, -2.918, 1.249), (273.0, 40.1)
WIND_FOOT = (-0.014, -0.045), (0.060, 0.008), 1.120
PINK_UNITS = (("corner middle", (1.8710, -2.7830)), ("south", (-0.5805, -2.8615)))
PINK_BODY = ((-0.072, -0.005, -0.021), (0.072, 0.010, 0.021))
PINK_KNOBS = ((-0.0300, 0.0010, 0.0050, 0.0130, SCREW), (0.0160, 0.0010, 0.0055, 0.0030, "#CFC6B2"), (0.0385, 0.0010, 0.0055, 0.0030, "#CFC6B2"))

# ================================================================ jack panels under the desk's edge (D), right, forward and up
JACKS = (  # the point its sizes count from, and the bearing it looks to
    ((2.3983, 0.7412, 0.800), 184.0),
    ((2.4001, -0.8200, 0.800), 184.0),
    ((1.7605, -2.2096, 0.800), 229.3),
    ((1.2398, -2.3844, 0.800), 274.0),
    ((0.2460, -2.3862, 0.800), 274.0),
    ((-0.6604, -2.3862, 0.800), 274.0),
    ((-2.0273, -1.8707, 0.8015), 320.4),
    ((-2.4258, -0.6430, 0.800), 2.9),
)
JACK_BODY, JACK_DEPTHS = ((-0.1545, 0.0391), (-0.1228, -0.0323), (0.1187, -0.0323), (0.1503, 0.0391)), (-0.1023, 0.0930)
JACK_FACE, JACK_FRONT = (-0.0978, -0.0323, 0.0838, 0.0218), 0.0940  # the part of the front that takes the picture, and how far forward it lies
JACK_PICTURE = (-0.0978, -0.0350, 0.0838, 0.0218)  # what the whole picture covers there
JACK_HOLE, JACK_HOLE_BACK = (-0.0808, -0.0137, 0.0034, 0.0190), 0.0823
JACK_PLATE, JACK_BLOCK = ((0.0070, 0.0930, -0.0088), (0.0324, 0.0958, 0.0200)), ((0.0373, 0.0930, -0.0165), (0.0622, 0.1069, 0.0212))
JACK_KNOB = (0.0489, 0.0060, 0.0064, 0.0127, BLACK)

# ================================================================ the two knob units (D)
UNITS, UNIT_UP = (((2.4425, 2.0047, 1.0062), 132.5), ((2.8083, -1.6870, 0.8538), 192.5)), 30.0
UNIT_FACE, UNIT_WIDE = (0.3345, 0.0857), 0.173  # wide and high; half as wide as the box
UNIT_BOX = ((0.0200, -0.0385), (0.0200, -0.0918), (-0.0620, -0.0918), (-0.0620, 0.0362), (-0.0232, 0.0362))  # from its side: forward and up
UNIT_PHOTO, UNIT_BUTTONS = (1024, 256), (  # the size of its photo, and left, top, right and bottom of each button there
    (20, 42, 62, 80),
    (84, 42, 128, 82),
    (32, 137, 72, 174),
    (78, 137, 116, 174),
    *((163 + 48 * i, 44 + 47 * j, 205 + 48 * i, 84 + 47 * j) for j in (0, 1, 2) for i in (0, 1)),
)
UNIT_KNOBS = ((-0.0572, -0.0159, 0.0254, 0.0659, 0.1072, 0.1484), (0.0215, -0.0229)), (0.0079, 0.0159), (0.0054, 0.0111)  # middles; radius and height

# ================================================================ keyboards (D)
RADAR_KEYBOARDS = (  # the middle of the key plate's foot, and the bearing it is read from
    ((2.4472, -0.0505, DESK), 184.0),
    ((-0.1875, -2.4237, DESK), 273.1),
    ((0.7905, -2.4237, DESK), 273.1),
)
BALL_ASIDE = (0.3869, -0.0118, 0.0)  # the ball stands to the right of the keys here: from its place in the shared module to its own
KEY_SHEET = (512, 480)  # pixels of the picture of the keys, which the block of keys fills
FLIGHT_KEYBOARD = ((-2.2632, -1.0495, 0.7579), 3.5)
COMPUTER_KEYS = (((-0.5963, 2.6232, 0.9284), (92.1, 86.8)),)

# ================================================================ the red telephone (D)
DIAL_PLATE = 455  # the picture on the dark plate round its dial
# What of its red body goes from under that plate, or the cut pushes it through: how much of the plate's width and height, and from where to where.
UNDER_PLATE = (0.97, (-0.020, 0.001))

# ================================================================ lamps (D, lowered with the ceiling): the middle of the lens and the way it looks
RAIL = 3.580  # the middle of the rails, where their necks end
LAMPS = (
    (-1.167, -1.545, 3.360, -0.009, -0.007, -1.000),
    (-1.106, 0.267, 3.359, 0.111, 0.057, -0.992),
    (-1.105, -0.655, 3.360, 0.243, -0.015, -0.970),
    (-0.851, 0.503, 3.360, -0.007, 0.009, -1.000),
    (-0.848, -1.897, 3.360, -0.007, 0.009, -1.000),
    (0.040, 0.440, 3.360, -0.015, -0.243, -0.970),
    (0.043, -1.959, 3.360, -0.015, -0.243, -0.970),
    (0.962, 0.441, 3.359, 0.057, -0.111, -0.992),
    (0.964, -1.958, 3.359, 0.057, -0.111, -0.992),
    (1.187, -1.593, 3.360, -0.009, -0.006, -1.000),
    (1.249, 0.220, 3.359, 0.111, 0.057, -0.992),
    (1.250, -0.702, 3.360, 0.243, -0.015, -0.970),
)

# ================================================================ radio, printer, microwave, thermostat (D)
RADIO, RADIO_FOOT = ((2.8406, -0.2660, 0.8684), (181.1, 18.1)), 0.8684  # the foot of its back edge; the height its block ends at
RADIO_BLOCK = ((2.7200, -0.2700), (0.134, 0.125), (TROUGH, RADIO_FOOT))
PRINTER = ((2.5725, 1.4200, 0.5090), 184.0)  # the middle of its front, under it by what the shared module measures from
MICROWAVE = Microwave(  # as it looks to its bearing: right, forward and up of the axis
    bearing=94.0,
    body=((-1.6504, -3.0179, 0.5112), (-1.0953, -2.7330, 0.8159)),
    faces=(  # dark panel, window, panel of the keys, display
        (-1.6347, 0.5649, -1.1834, 0.7622, -2.7320, "#696969"),
        (-1.5755, 0.5990, -1.2516, 0.7142, -2.7310, "#8E8E8E"),
        (-1.1806, 0.5649, -1.1111, 0.7622, -2.7320, "#696969"),
        (-1.1695, 0.7247, -1.1157, 0.7488, -2.7310, "#8E8E8E"),
    ),
    kept=0.0,  # nothing: his handle alone is over the budget of the whole
    feet=0.0,
)
MICROWAVE_BAR_BEVEL = 0.007  # of the two front edges of its handle's bar (C)
MICROWAVE_HANDLE = (  # a bar and its two feet, two corners each
    ((-1.2326, -2.7030, 0.5300), (-1.2042, -2.6860, 0.7980)),
    ((-1.2326, -2.7335, 0.5300), (-1.2042, -2.7030, 0.5560)),
    ((-1.2326, -2.7335, 0.7720), (-1.2042, -2.7030, 0.7980)),
)
DASH_LONG, DASH_THIN = 0.10, 0.002  # metres: from the eye a triangle longer and thinner than this breaks into dashes
# The thermostat hangs under the supervisor's desk: middle of its front, bearing, two corners about it, its display. The fire alarm hangs on the wall
# of the stair: a point of the wall, bearing, two corners; its bar, the field under it and its disc.
THERMOSTAT = ((-1.4373, 0.6872, 0.7696), 4.0), ((-0.0833, -0.0460, -0.0580), (0.0833, 0.0, 0.0580)), (-0.034, -0.004, 0.034, 0.036)
ALARM = ((-1.6816, 0.8009, 1.0121), 94.0), ((-0.0434, -0.007, -0.0563), (0.0434, 0.0150, 0.0563))
ALARM_BAR, ALARM_FIELD, ALARM_DISC = ((-0.0313, 0.014, 0.0157), (0.0313, 0.0190, 0.0308)), (-0.0313, -0.0276, 0.0078, 0.0028), (0.0, 0.0462, 0.0082)

# ================================================================ where each picture lies (C): left, top, wide, high in pixels of its sheet
PLACES = {
    "computer keys": (6, 6, 488, 148),
    "knob unit": (506, 6, 512, 131),
    "radar keys": (6, 166, *KEY_SHEET),
    "landing": (530, 166, 352, 240),
    "handset": (894, 166, 100, 152),
    "switch": (894, 330, 80, 90),
    "field panel": (530, 432, 360, 285),
    "louvre": (902, 432, 110, 110),
    "visual range": (6, 658, 300, 205),
    "recorders": (318, 658, 176, 200),
    "broadcast unit": (530, 729, 136, 200),
    "message unit": (678, 729, 296, 152),
    "jack panel": (6, 875, 288, 75),
    "voice": (6, 6, 330, 253),
    "wind": (6, 271, 220, 160),
    "clock": (348, 6, 158, 37),
    "range": (348, 55, 158, 40),
    "digits": (348, 107, 100, 49),
    "printer": (348, 168, 158, 63),
}
SHEETS = Sheets(PLACES, on_screens=("voice", "wind", "clock", "range", "digits", "printer"), pictures=1024, screens=512)
# ================================================================ pictures (brief, "Pictures"); places from 0 to 1 from the left and the top
READ = (91, 146, 151, 157, 161, 168, 169, 373, 454, 479)  # the only pictures of DN's that cab_cut.py may open
PHOTO_OF = {
    "computer keys": 454,
    "knob unit": 91,
    "handset": 168,
    "switch": 161,
    "visual range": 479,
    "recorders": 146,
    "broadcast unit": 151,
    "message unit": 157,
    "jack panel": 169,
}
WIND_PHOTO = 373
SCREEN_PICTURES = {"radar": 1024, "info": 1024, "flow": 512, "clearance": 512, "lights": 512}  # pixels a side
TOWER_NAME = "SAN JOSE ATCT"  # on the information screens
LETTER_J = "4641301001"  # the shared capitals have none: its stroke, on their grid
RUNWAYS = (((336.5, 1855), (119.0, 1687)), ((329.5, 1807), (126.5, 1616)))  # bearing and metres of both ends from the tower: 12L/30R, 12R/30L
RUNWAY_ROOM = (0.10, 0.20, 0.75, 0.85)
RANGE_LINES, LANDING_NUMBER = ("12R 6500", "30L 6500"), "30L"

# The radar map (D, by eye). Its circles are round on the screens, which are wider than high, so in the square picture they are narrower than high.
RADAR_LINE, RADAR_ROUND = 3.0, 0.3329 / 0.3981  # pixels; a circle's width in parts of its height
RADAR_AREA = (0.445, 0.470), 0.222, (91.0, 322.0)  # its middle, radius, and from where to where it runs anticlockwise by the left, degrees
RADAR_AREA_SIDE = ((0.612, 0.521), (0.574, 0.493), (0.594, 0.452), (0.505, 0.335))  # from the end of that arc back to its start
RADAR_CIRCLES = (((0.210, 0.400), 0.190), ((0.640, 0.470), 0.120))  # dashed
RADAR_DASH = (0.020, 0.013)  # drawn, left out
RADAR_COURSE, RADAR_COURSE_DASHED = ((0.41, 0.45), (0.92, 0.94)), (0.55, 0.59)  # the approach course, and from where on it is dashed
RADAR_CROSS, RADAR_CROSS_STEP = 0.050, 0.040  # its cross strokes: how long, and from one to the next
RADAR_RUNWAYS, RADAR_RUNWAY = ((0.434, 0.476), (0.446, 0.464)), 0.040  # the middles of the two, and how long each is, on the line of the course
RADAR_TARGETS = ((485, 495), (560, 575), (690, 700), (300, 420), (660, 250))  # pixels (C)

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

# The front of the landing system, in the pixels of DN's photo, 900 by 900 (D). Without its maker's name and plate.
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
LANDING_PAINTS = LandingPaints(ground="#3A464E", ink="#C3CBD0", screw="#9EA3A6", lamps=(("#5C6A72", 6.0), ("#C9B82A", 7.0), ("#C9CCC8", 8.0)))

# The field panels: five rows of slots, their left and right ends, how high one is; the screws down each side.
FIELD_PAINTS = ("#828C8A", "#3F4648", "#5E6765", "#9AA3A1")  # ground, slots, screws, the light edge of a slot
FIELD_ROWS, FIELD_SLOTS, FIELD_SLOT = np.linspace(0.27, 0.90, 5), ((0.11, 0.50), (0.57, 0.70), (0.77, 0.90)), 0.055
FIELD_SCREWS = tuple((x, y) for x in (0.035, 0.965) for y in np.linspace(0.07, 0.93, 6))
LOUVRE_ROWS, LOUVRE_COLUMNS, LOUVRE_SLIT = 10, 4, (0.72, 0.30)  # slits of one picture, and how wide and high one is in parts of its field
LOUVRE_HIGH = 0.134  # metres a picture is high (D)
TILE_PAINTS = TilePaints(
    carpet=("#1C2225", "#2C3338", "#3E464C"), laminate=DESK_TOP, wood=DESK_TOP, ceiling=CEILING_PAINT, ceiling_line="#616466"
)

# Beside the cut, never in the repo: the SHA-256 of each name of a person or maker that the gate looks for, in small letters, one a line.
NAMES = "cab-names.txt"


def paint_of(picture, colour, alpha, group):
    """The material and the paint (hex) that stand for one of DN's."""
    if alpha < 1:
        return "cab_plain", CLEAR[group]
    if picture >= 0:
        return next((m, h) for low, high, m, h in PICTURES if low <= picture <= high)
    stored = to_hex(textures.to_srgb(colour))
    if group == "chairs" and stored in FOOT_RING:
        return "cab_metal", METAL
    if group == "copier" and stored in COPIER_WHITES:
        return "cab_plain", COPIER
    return "cab_plain", PLAIN.get(stored) or held(colour, CHROMA_MOST, (LIGHT_LEAST, LIGHT_MOST))


# ================================================================ DN's parts and what closes his room
def build_room(cut):
    """What is no thing of its own: carpet, desks, trough, fronts, supervisor's desk, stair and parapets, and the faces that close it."""
    corners, looks = of_the_author(cut, "room")
    corners, looks, planes = level_planes(corners, looks)
    floor = np.char.startswith(looks, "carpet") & (np.abs(corners[..., 2]).max(1) < 0.002)
    walls = np.char.startswith(looks, plain(STAIR)) | np.char.startswith(looks, plain(FRONT))
    cases = is_case(corners, looks)
    fronts = ~floor & ~walls & ~cases
    parts = [halved(corners[walls], looks[walls], *LONG_WALLS), halved(corners[fronts], looks[fronts], *LONG_FRONTS)]
    made = [finish(*(np.concatenate(field) for field in zip(*parts, strict=True))), *build_cases(corners[cases], looks[cases])]
    made += [*planes, *close_holes(), wall_door()]
    if floor.any():  # none is seen when the winding is left as it is
        made.append(build_carpet(corners[floor], CARPET))
    return join(made)


def split_long(corners, looks, most):
    """Splits every edge longer than most in the middle, on both of its faces alike, until none is left."""
    while (long := np.linalg.norm(np.roll(corners, -1, 1) - corners, axis=2) > most).any():
        parts = [split_triangle(c, (c + np.roll(c, -1, 0)) / 2, w) for c, w in zip(corners, long, strict=True)]
        corners, looks = np.array([t for p in parts for t in p]), np.repeat(looks, [len(p) for p in parts])
    return corners, looks


def is_case(corners, looks):
    """Which triangles are those of the sloped cases."""
    return (looks == plain(CONSOLE)) & (corners[..., 2].min(1) > CASE_Z[0]) & (corners[..., 2].max(1) < CASE_Z[1])


def looking(point, normal, roll=0.0):
    """The place of a thing at a point that looks along a normal, rolled to the left by degrees."""
    bearing = AXIS - math.degrees(math.atan2(normal[1], normal[0]))
    return facing(FRAME, point, bearing, math.degrees(math.asin(min(normal[2], 1.0))), roll)


def gridded(corners, place, step, look):
    """Flat triangles as one sheet cut along a square grid of so many metres. place lies in their plane and looks out of it."""
    own = place.own(corners)[..., [0, 2, 1]] * CARPET_GRID / step  # right, up, out: build_carpet cuts a level sheet, along a grid of its own
    own[..., 2] = 0.0
    sheet = build_carpet(own, WHITE)
    flat_corners = np.dstack([sheet.corners[..., 0], np.zeros(sheet.corners.shape[:2]), sheet.corners[..., 1]]) * step / CARPET_GRID
    material, paint = look.split()[:2]
    n = len(sheet)
    return Soup(place.world(flat_corners), np.tile(place.ways[1], (n, 3, 1)), [material] * n, [paint] * n)


def level_planes(corners, looks):
    """Takes the large planes of the stair's white walls and of the desk tops out of a group and gives them back as sheets cut along a grid.

    The author's faces there are fans of long triangles, on which the shading of their few corners draws diagonals.
    """
    way = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])
    large = np.linalg.norm(way, axis=1) / 2
    way /= np.maximum(2 * large, 1e-12)[:, None]
    waiting, made = (looks == plain(STAIR)) | (looks == f"laminate {DESK_TOP}"), []
    gone = np.zeros(len(corners), bool)
    for t in np.argsort(-large):
        if not waiting[t]:
            continue
        near = np.abs((corners - corners[t, 0]) @ way[t]).max(1) < PLANE_OFF
        mine = waiting & near & (way @ way[t] > PLANE_SQUARE) & (looks == looks[t])
        waiting &= ~mine
        if large[mine].sum() > PLANE_LEAST:
            made.append(gridded(corners[mine], looking(corners[t, 0], way[t]), PLANE_GRID, looks[t]))
            gone |= mine
    return corners[~gone], looks[~gone], made


def fronts_of(corners):
    """The name of each sloped case whose front some of these triangles are, and which of them."""
    face = normalised(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]))
    for case, low, high in FRONTS:
        normal, off = CASES[case]
        mine = (np.abs(corners @ normal - off).max(1) < FRONT_OFF) & (face @ normal > FRONT_SQUARE)
        mine &= ((corners[..., :2] > low) & (corners[..., :2] < high)).all((1, 2))
        if mine.any():  # none where this case is in another group, or where the winding is left as it is
            yield case, mine


def build_cases(corners, looks):
    """The author's sloped cases, each with a new front: one sheet in the outline of his, which has holes where his devices are let in."""
    front = np.zeros(len(corners), bool)
    for case, mine in fronts_of(corners):
        front |= mine
        points = corners[mine].reshape(-1, 3)
        place = on_front(case, points[:, :2].mean(0), 0.0)
        spots = place.own(points)[:, [0, 2]]
        outline = np.insert(spots[convex_hull_2d(spots.tolist())], 1, 0.0, axis=1)
        sheet = Parts()
        sheet.face(outline, plain(CONSOLE), (0, 1, 0))
        yield gridded(place.world(np.array(sheet.corners))[:, [0, 2, 1]], place, FRONT_GRID, plain(CONSOLE))
    if not front.all():
        yield finish(*split_long(corners[~front], looks[~front], CASE_EDGE))


def wall_door():
    """The cupboard door in the wall of the stair: a thin plate with the gap round its leaf, and a lock."""
    middle, bearing, (x, z) = WALL_DOOR
    made, (inset, wide), (right, up, radius, high) = Parts(), WALL_DOOR_GAP, WALL_DOOR_LOCK
    made.box((-x, 0.0, -z), (x, WALL_DOOR_THICK, z), plain(DOOR))
    outer, inner = ((-x + d, -z + d, x - d, z - d) for d in (inset, inset + wide))
    border(made, outer, inner, WALL_DOOR_THICK + 0.0006, plain(SLIT))
    made.lathe((right, WALL_DOOR_THICK, up), ((-0.001, radius), (high, 0.85 * radius)), KNOB_SIDES, f"cab_metal {METAL}")
    return made.soup().placed(facing(FRAME, middle, bearing))


def close_holes():
    """Faces for the places where DN's room is open to what lies below."""
    for (ax, ay), (bx, by), (low, high), paint in INNER_WALLS:
        inward = (-(ax + bx), -(ay + by), 0)
        yield flat([(ax, ay, low), (bx, by, low), (bx, by, high), (ax, ay, high)], "cab_plain", paint, inward)
    (x0, y0), (x1, y1), z = STAIR_BOTTOM
    yield flat([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], "cab_plain", "#17191B", (0, 0, 1))


def build_light_gun(cut):
    """The author's light gun with the cord it hangs on."""
    x, y, foot = CORD
    r, turns = CORD_THICK / 2, 2 * np.pi * np.arange(CORD_SIDES) / CORD_SIDES
    cord = Parts()
    cord.loft([[(x + r * math.cos(t), y + r * math.sin(t), z) for t in turns] for z in (foot, CEILING[2])], plain(BLACK), (False, False))
    return join([finish(*cut.part("light gun")), cord.soup()])


# ================================================================ the new sill and ceiling
def build_sill(leave_out_side):
    """One closed ring in which our posts stand. Its top is a shelf from the author's trough to our glass."""
    return sill_ring(FRAME, SILL, BEVEL, SILL_PAINT, SIDES[-1] if leave_out_side else None)


def build_ceiling(cut):
    """A level face over the room, the strip that falls from its edge to our glass head, and the rails of the lamps with their hangers."""
    ceiling, *strip = ceiling_and_strip(FRAME, CEILING, STRIP_FOOT, CEILING_PAINT)
    hangers = Parts()
    for x, y in HANGERS:
        low, high = (x - HANGER, y - HANGER, HANGER_FOOT), (x + HANGER, y + HANGER, CEILING[2])
        hangers.box(low, high, plain(CONSOLE), ends=(False, False))
    return join([ceiling, finish(*cut.part("tracks")), *strip, hangers.soup()])


# ================================================================ pictures
def draw_images(photos):
    """Every image of the cab by its name."""
    STROKES["J"] = LETTER_J
    screens = {"radar": draw_radar(draw_radar_map(SCREEN_PICTURES["radar"]), SCREEN_PICTURES["radar"], RADAR_TARGETS)}
    screens |= {"info": draw_info(SCREEN_PICTURES["info"], TOWER_NAME), "flow": draw_flow(SCREEN_PICTURES["flow"])}
    screens |= {"clearance": draw_clearance(SCREEN_PICTURES["clearance"]), "lights": draw_lights(SCREEN_PICTURES["lights"], RUNWAYS, RUNWAY_ROOM)}
    screens |= {"screens": draw_screens(photos[str(WIND_PHOTO)], SHEETS.screens, PLACES, LANDING_NUMBER)}
    draw_visual_range(screens["screens"], PLACES["range"], *RANGE_LINES)
    tiles = draw_tiles(TILE_PAINTS, TILES)
    found = {name: photos[str(number)] / 255 for name, number in PHOTO_OF.items()}
    panels = {"radar keys": draw_radar_keys, "landing": draw_landing_panel, "field panel": draw_field_panel, "louvre": draw_louvre}
    found |= {name: draw(*PLACES[name][2:]).pixels for name, draw in panels.items()}
    drawn = {name: made.pixels for name, made in screens.items()} | {name: tiles[name] for name in TILES}
    return draw_all(drawn, {"pictures": draw_pictures(found, SHEETS).pixels})


def dashes(points, drawn, left_out):
    """The pieces of a line through points that a dashed line shows, each as points of its own."""
    points = np.asarray(points, float)
    far = np.insert(np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1)), 0, 0.0)
    for start in np.arange(0.0, far[-1], drawn + left_out):
        at = np.linspace(start, min(start + drawn, far[-1]), 6)
        yield np.column_stack([np.interp(at, far, points[:, k]) for k in (0, 1)])


def on_map(middle, radius, degrees):
    """Points of a circle of the radar map, anticlockwise from its right."""
    turns = np.radians(degrees)
    return np.column_stack([middle[0] + RADAR_ROUND * radius * np.cos(turns), middle[1] - radius * np.sin(turns)])


def draw_radar_map(size):
    """How much of each pixel the lines of the radar map cover, 0 to 255."""
    made, white = Sheet(size, size, "#000000"), "#FFFFFF"
    middle, radius, (start, end) = RADAR_AREA
    lines = [np.concatenate([on_map(middle, radius, np.linspace(start, end, 90)), RADAR_AREA_SIDE])]
    lines[0] = np.concatenate([lines[0], lines[0][:1]])
    for circle in RADAR_CIRCLES:
        lines += dashes(on_map(*circle, np.linspace(0, 360, 120)), *RADAR_DASH)
    (start, end), dashed = np.array(RADAR_COURSE), np.array(RADAR_COURSE_DASHED)
    way = normalised(end - start)
    across = 0.5 * RADAR_CROSS * np.array([way[1], -way[0]])
    lines += [np.array([start, dashed]), *dashes((dashed, end), *RADAR_DASH)]
    crosses = np.arange(RADAR_CROSS_STEP, np.linalg.norm(end - dashed), RADAR_CROSS_STEP)
    lines += [np.array([dashed + s * way - across, dashed + s * way + across]) for s in crosses]
    lines += [np.array([spot - 0.5 * RADAR_RUNWAY * way, spot + 0.5 * RADAR_RUNWAY * way]) for spot in np.array(RADAR_RUNWAYS)]
    for line in lines:
        made.line(line * size, RADAR_LINE, white)
    return made.pixels[..., 0] * 255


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


def draw_landing_panel(wide, high):
    """The front of the landing system, with the dark window behind its digits where SCREEN_IN has them."""
    size, (_, (x, z), (x1, z1)) = FACES["landing"][0], SCREEN_IN["landing"]
    across, down = (LANDING_SIZE[k] / LANDING_PHOTO for k in (0, 1))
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


def draw_field_panel(wide, high):
    """A plate with five rows of slots and a row of screws down each side. Its lamp and knob are shapes."""
    ground, dark, screw, light = FIELD_PAINTS
    made = Sheet(wide, high, ground)
    for y in FIELD_ROWS:
        for left, right in FIELD_SLOTS:
            box = np.array([left * wide, (y - FIELD_SLOT / 2) * high, right * wide, (y + FIELD_SLOT / 2) * high])
            made.box(box + [0, 0, 0, 2], light)
            made.box(box, dark)
    for x, y in FIELD_SCREWS:
        spot = np.array([x * wide, y * high])
        made.line([spot, spot + (0.01, 0)], 7.0, screw)
    return made


def draw_louvre(wide, high):
    """The slits of a cupboard door."""
    made, (across, down) = Sheet(wide, high, CUPBOARD), (wide / LOUVRE_COLUMNS, high / LOUVRE_ROWS)
    half, thick = LOUVRE_SLIT[0] * across / 2, LOUVRE_SLIT[1] * down
    for row in range(LOUVRE_ROWS):
        for column in range(LOUVRE_COLUMNS):
            x, y = (column + 0.5) * across, (row + 0.6) * down
            made.line([(x - half + thick / 2, y), (x + half - thick / 2, y)], thick, SLIT)
    return made


def louvred(soup):
    """The same triangles with the louvres' places in their picture. Each field of slits is one upright rectangle, of which a triangle is half."""
    mine = (soup.material == "pictures") & (soup.paint == LOUVRE)
    if not mine.any():
        return soup
    corners, uv = soup.corners[mine], soup.uv.copy()
    side = normalised(np.cross([0.0, 0.0, 1.0], np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])))
    right = np.einsum("nij,nj->ni", corners, side)
    right -= right.min(1, keepdims=True)
    down = corners[..., 2].max(1, keepdims=True) - corners[..., 2]
    place = picture_place(SHEETS, "louvre")
    uv[mine] = np.stack(place(right / np.maximum(right.max(1, keepdims=True), 1e-6), 1 - np.minimum(down / LOUVRE_HIGH, 1)), 2)
    return Soup(soup.corners, soup.normals, soup.material, soup.paint, uv)


# ================================================================ places
def on_front(case, spot, over, roll=0.0):
    """The place of a thing that lies square to the front of a case, over metres before it. spot is X and Y of its middle."""
    normal, off = np.array(CASES[case][0]), CASES[case][1]
    z = (off + over - normal[:2] @ spot) / normal[2]
    return looking((*spot, z), normal, roll)


def knob_plates():
    """The place of every knob plate, and that of the speaker that belongs to it."""
    wide, high = KNOB_PLATE
    for case, joint, side in KNOB_UNITS:
        middle = on_front(case, joint, OVER_FRONT)
        off = np.array([0, 0, high / 2]) if side == "over" else np.array([wide / 2, 0, 0])
        yield Place(middle.world(-off), middle.ways), Place(middle.world(off), middle.ways)


def voice_places():
    """The place of every voice panel, those on their feet last."""
    return [on_front(case, spot, OVER_VOICE) for case, spot in VOICE_ON_CASES] + [facing(FRAME, middle, *looks) for middle, looks in VOICE_FREE]


def wind_places():
    """The place of every wind display, the one on top of its case last."""
    return [on_front(case, spot, OVER_WIND) for case, spot in WINDS] + [facing(FRAME, WIND_ON_TOP[0], *WIND_ON_TOP[1])]


def around(wide, high, less=0.014):
    """The room of a flat thing of the author's, a little wider than it is."""
    return (-wide / 2 - less, -0.008, -high / 2 - less), (wide / 2 + less, 0.045, high / 2 + less)


def rooms():
    """Where a new device takes the place of one of the author's that is no group of its own: its place, and two corners about it."""
    made = [(on_front(case, spot, OVER_FRONT, roll), around(*FACES[picture][0])) for picture, case, spot, roll in PANELS]
    made += [(place, around(*KNOB_PLATE)) for pair in knob_plates() for place in pair]
    made += [(place, ((-0.168, -0.120, -0.152), (0.163, 0.020, 0.149))) for place in voice_places()]
    made += [(on_front(case, spot, OVER_FRONT), around(*CLOCK)) for case, spot in CLOCKS]
    made += [(place, ((-0.115, -0.050, -0.105), (0.115, 0.035, 0.105))) for place in wind_places()]
    made += [(on_front(case, spot, OVER_FRONT), ((-0.085, -0.035, -0.036), (0.085, 0.040, 0.036))) for case, spot in PINK_UNITS]
    made += [(facing(FRAME, *row), ((-0.158, -0.106, -0.036), (0.154, 0.125, 0.043))) for row in JACKS]
    made += [(facing(FRAME, middle, bearing, UNIT_UP), ((-0.190, -0.110, -0.110), (0.190, 0.050, 0.070))) for middle, bearing in UNITS]
    (point, bearing), (low, high), _ = THERMOSTAT
    return [*made, (facing(FRAME, point, bearing), (np.array(low) - 0.004, np.array(high) + 0.004))]


def of_the_author(cut, name):
    """What stays of a group of the cut beside the new devices: corners and looks."""
    corners, looks = cut.part(name)
    gone = np.zeros(len(corners), bool)
    for place, room in rooms():
        gone |= inside(corners, place, room)
    for low, high in SCRAPS:
        gone |= boxed(corners, low, high)
    paper = np.any([boxed(corners, *box) for box in PAPERS], axis=0) & (looks == plain(WHITE))
    looks = np.where(paper, plain(PAPER), looks)
    corners = corners.copy()
    for low, high, way in MOVED:
        corners[boxed(corners, low, high)] += way
    print("STAYS", name, int((~gone).sum()), "of", len(gone))
    return corners[~gone], looks[~gone]


# ================================================================ devices on the cases
def knob(made, spot, radius, high, paint):
    """A round knob that stands before the face of a panel. spot is right and up of its middle."""
    x, z = spot
    made.lathe((x, 0.0, z), ((-0.001, radius), (0.7 * high, 0.92 * radius), (high, 0.74 * radius)), KNOB_SIDES, plain(paint))


def disc(made, spot, radius, before, paint):
    """A flat round spot on a face."""
    x, z = spot
    turns = np.radians(np.arange(8) * 45 + 22.5)
    made.face([(x + radius * math.cos(t), before, z + radius * math.sin(t)) for t in turns], plain(paint), (0, 1, 0))


def sheet_of(made, box, before, paint):
    """A flat rectangle that looks forward; box holds its left, foot, right and head."""
    x0, z0, x1, z1 = box
    made.face([(x0, before, z0), (x1, before, z0), (x1, before, z1), (x0, before, z1)], plain(paint), (0, 1, 0))


def border(made, outer, inner, before, look):
    """A flat frame between two rectangles that looks forward."""
    corners = lambda box: ((box[0], before, box[1]), (box[2], before, box[1]), (box[2], before, box[3]), (box[0], before, box[3]))
    one, two = corners(outer), corners(inner)
    for i in range(4):
        j = (i + 1) % 4
        made.face([one[i], one[j], two[j], two[i]], look, (0, 1, 0))


def walls_of(made, box, back, front, look):
    """The four inner walls of a hole in a face."""
    x0, z0, x1, z1 = box
    ring = ((x0, z0), (x1, z0), (x1, z1), (x0, z1))
    middle = np.array([(x0 + x1) / 2, (back + front) / 2, (z0 + z1) / 2])
    for (ax, az), (bx, bz) in zip(ring, (*ring[1:], ring[0]), strict=True):
        wall = np.array([(ax, back, az), (bx, back, bz), (bx, front, bz), (ax, front, az)])
        made.face(wall, look, middle - wall.mean(0))


def voice_panel():
    """One voice panel, closed behind: its housing with slits in the top, a black rim, a pale plate and the dark ground of its screen."""
    made, (back, rim, front) = Parts(), VOICE_DEPTHS
    x0, z0, x1, z1 = VOICE_OUTER
    less = VOICE_LESS
    made.box((x0 + less, back, z0 + less), (x1 - less, rim, z1 - less), plain(HOUSING))
    ring = lambda y: [(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)]
    made.loft([ring(rim), ring(front)], plain(BLACK), (True, False))
    border(made, VOICE_OUTER, VOICE_PLATE, front, plain(BLACK))
    border(made, VOICE_PLATE, VOICE_HOLE, front, plain("#A9ABAC"))
    walls_of(made, VOICE_HOLE, 0.0, front, plain(DARK))
    sheet_of(made, VOICE_HOLE, 0.0, SCREEN)
    for spot in VOICE_SCREWS:
        disc(made, spot, 0.0048, front + 0.0006, SCREW)
    wide, (y0, y1) = VOICE_SLIT
    for x in VOICE_SLITS:
        z = z1 - less + 0.0006
        made.face([(x - wide / 2, y0, z), (x + wide / 2, y0, z), (x + wide / 2, y1, z), (x - wide / 2, y1, z)], plain(RADAR_PANEL_PAINT), (0, 0, 1))
    return made.soup()


def build_voice_panels(cut):
    """All voice panels with their screens, and a foot under each of those that stand free."""
    one, places = voice_panel(), voice_places()
    into, half = VOICE_FOOT
    feet = [foot_of(FRAME, place, (into, half), TROUGH, CONSOLE) for place in places[-len(VOICE_FREE) :]]
    screens = [screen_in(place, "voice", (0.0, 0.0), (0.190, 0.146)) for place in places]
    return join([finish(*of_the_author(cut, "voice panels")), *(one.placed(place) for place in places), *screens, *feet])


def screen_in(place, kind, spot, size):
    """A small screen before the face of a thing: its picture, right and up of the thing's middle, wide and high."""
    out = place.ways[1]
    looks = AXIS - math.degrees(math.atan2(out[1], out[0])), math.degrees(math.asin(out[2]))
    return small_screen(FRAME, (kind, place.world((spot[0], 0.0, spot[1])), size, looks), (), SHEETS, WHITE)


def knob_plate():
    """A pale plate with six knobs, their pointers, and thin lines round each pair."""
    made, (wide, high) = Parts(), KNOB_PLATE
    made.box((-wide / 2, PLATE_FOOT, -high / 2), (wide / 2, 0.0, high / 2), plain(CREAM))
    for x, z, radius, turned in PLATE_KNOBS:
        knob(made, (x, z), radius, KNOB_HIGH, BLACK)
        way = np.array([math.sin(math.radians(turned)), math.cos(math.radians(turned))])
        side = 0.0011 * np.array([way[1], -way[0]])
        ends = (0.1 * radius * way - side, 0.1 * radius * way + side, 0.7 * radius * way + side, 0.7 * radius * way - side)
        made.face([(x + a, KNOB_HIGH + 0.0005, z + b) for a, b in ends], plain(WHITE), (0, 1, 0))
    for x0, z0, x1, z1 in PLATE_FRAMES:
        line = PLATE_LINE
        border(made, (x0, z0, x1, z1), (x0 + line, z0 + line, x1 - line, z1 - line), 0.0005, plain("#8E8877"))
    for spot in PLATE_SCREWS:
        disc(made, spot, 0.0032, 0.0006, SCREW)
    return made.soup()


def speaker_plate():
    """The pale plate beside it, with a dark speaker and two small jacks."""
    made, (wide, high) = Parts(), KNOB_PLATE
    made.box((-wide / 2, PLATE_FOOT, -high / 2), (wide / 2, 0.0, high / 2), plain(CREAM))
    (x0, z0), (x1, z1) = SPEAKER
    sheet_of(made, (x0, z0, x1, z1), 0.0006, DARK)
    for x, z in SPEAKER_JACKS:
        sheet_of(made, (x - 0.0026, z - 0.0026, x + 0.0026, z + 0.0026), 0.0006, DARK)
    return made.soup()


def flat_panel(picture):
    """A thin plate with a picture, raised buttons and knobs, about the middle of its face."""
    (wide, high), buttons, knobs = FACES[picture]
    boxes = tuple((x0 + wide / 2, high / 2 - z1, x1 + wide / 2, high / 2 - z0) for x0, z0, x1, z1 in buttons)
    made, _, _ = panel(Front(picture, (wide, high), ((wide, high), *boxes), (), None), PLATE_FOOT, SHEETS, BLACK)
    for x, z, *more in knobs:
        knob(made, (x, z), *more)
    return made.soup()


def clock_plate():
    made, (wide, high) = Parts(), CLOCK
    made.box((-wide / 2, PLATE_FOOT, -high / 2), (wide / 2, 0.0, high / 2), plain(CREAM))
    for x, z, *more in CLOCK_KNOBS:
        knob(made, (x, z), *more)
    return made.soup()


def wind_display():
    """A wind display's black housing, closed behind."""
    made = Parts(DARK)
    outer, inner, depths, bevel = WIND
    framed(made, (outer, inner, depths, bevel), SCREEN)
    x0, z0, x1, z1 = outer
    made.face([(x0, depths[0], z0), (x1, depths[0], z0), (x1, depths[0], z1), (x0, depths[0], z1)], plain(DARK), (0, -1, 0))
    soup = made.soup()
    knobs = Parts()
    for x, z, *more in WIND_KNOBS:
        knob(knobs, (x, z), *more)
    front = knobs.soup()
    front.corners[..., 1] += depths[1]
    return join([soup, front])


def pink_unit():
    made = Parts()
    made.box(*PINK_BODY, plain(PINK))
    for x, z, radius, high, paint in PINK_KNOBS:
        knob(made, (x, z), radius, PINK_BODY[1][1] + high, paint)
    return made.soup()


def build_consoles(cut):
    """The author's sloped cases with new panels, screens and clocks on their fronts."""
    corners, looks = of_the_author(cut, "consoles")
    case = is_case(corners, looks)
    made = [finish(corners[~case], looks[~case]), *build_cases(corners[case], looks[case])]
    plates = knob_plate(), speaker_plate()
    made += [one.placed(place) for pair in knob_plates() for one, place in zip(plates, pair, strict=True)]
    for picture, case, spot, roll in PANELS:
        place = on_front(case, spot, OVER_FRONT, roll)
        made.append(flat_panel(picture).placed(place))
        if picture in SCREEN_IN:
            made.append(screen_in(place, *SCREEN_IN[picture]))
    for case, spot in CLOCKS:
        place = on_front(case, spot, OVER_FRONT)
        made += [clock_plate().placed(place), screen_in(place, "clock", *CLOCK_DIGITS)]
    winds = wind_places()
    for place in winds:
        made += [wind_display().placed(place), screen_in(place, "wind", (0.0, 0.0), WIND_SCREEN)]
    made += [pink_unit().placed(on_front(case, spot, OVER_FRONT)) for case, spot in PINK_UNITS]
    into, half, low = WIND_FOOT
    return join([*made, foot_of(FRAME, winds[-1], (into, half), low, CONSOLE)])


# ================================================================ devices on, under and beside the desks
def jack_panel():
    """One jack panel: a box that narrows downward, its front with a picture, a sunk field, a plug's plate and a block with a knob."""
    made, uv = Parts(), picture_place(SHEETS, "jack panel")
    left, foot, right, head = JACK_PICTURE
    spot = lambda p: uv((p[0] - left) / (right - left), (p[2] - foot) / (head - foot))
    made.loft([[(x, y, z) for x, z in JACK_BODY] for y in JACK_DEPTHS], plain(CONSOLE), (True, False))
    x0, z0, x1, z1 = JACK_FACE
    hx0, hz0, hx1, hz1 = JACK_HOLE
    around_hole = ((hx0, hz1), (hx0, hz0), (hx1, hz0), (hx1, hz1))  # in the order of JACK_BODY
    for i, (a, b) in enumerate(zip(JACK_BODY, around_hole, strict=True)):
        ring = (JACK_BODY[i - 1], a, b, around_hole[i - 1])
        made.face([(x, JACK_DEPTHS[1], z) for x, z in ring], plain(CONSOLE), (0, 1, 0))
    for box in ((x0, z0, hx0, z1), (hx1, z0, x1, z1), (hx0, z0, hx1, hz0), (hx0, hz1, hx1, z1)):
        flat_picture(made, box, JACK_FRONT, spot)
    walls_of(made, JACK_HOLE, JACK_HOLE_BACK, JACK_FRONT, plain("#B9B09A"))
    flat_picture(made, JACK_HOLE, JACK_HOLE_BACK, spot)
    for (ax, ay, az), (bx, by, bz) in (JACK_PLATE, JACK_BLOCK):
        made.loft([[(x, y, z) for x, z in ((ax, az), (bx, az), (bx, bz), (ax, bz))] for y in (ay, by)], IN_PICTURES, (False, True), spot)
    x, z, radius, high, paint = JACK_KNOB
    turn = Parts()
    knob(turn, (x, z), radius, high, paint)
    turn = turn.soup()
    turn.corners[..., 1] += JACK_BLOCK[1][1]
    return join([made.soup(), turn])


def flat_picture(made, box, before, uv):
    """A flat rectangle that looks forward and carries a part of a picture."""
    x0, z0, x1, z1 = box
    made.face([(x0, before, z0), (x1, before, z0), (x1, before, z1), (x0, before, z1)], IN_PICTURES, (0, 1, 0), uv)


def build_jack_panels():
    one = jack_panel()
    return join([one.placed(facing(FRAME, *row)) for row in JACKS])


def build_knob_units():
    """The two units with twelve double knobs, each in the box it stands in."""
    front, _, _ = panel(Front("knob unit", UNIT_FACE, (UNIT_PHOTO, *UNIT_BUTTONS), (), None), -0.002, SHEETS, BLACK)
    (across, rows), (wide, high), (narrow, more) = UNIT_KNOBS
    for z in rows:
        for x in across:
            knob(front, (x, z), wide, high, BLACK)
            front.lathe((x, high - 0.001, z), ((0.0, narrow), (more, 0.85 * narrow)), 8, plain(DARK))
    box = Parts()
    box.prism(UNIT_BOX, lambda p, x: (x, p[0], p[1]), (-UNIT_WIDE, UNIT_WIDE), plain(CONSOLE))
    front, box = front.soup(), box.soup()
    made = [box.placed(facing(FRAME, middle, bearing)) for middle, bearing in UNITS]
    return join([*made, *(front.placed(facing(FRAME, middle, bearing, UNIT_UP)) for middle, bearing in UNITS)])


def key_rows():
    """Top and foot of each row of the radar keys in their picture, in pixels."""
    top, foot = KEY_ROWS[0][0], KEY_ROWS[-1][1]
    return tuple(((far - top) / (foot - top) * KEY_SHEET[1], (near - top) / (foot - top) * KEY_SHEET[1]) for far, near in KEY_ROWS)


def build_radar_keyboards():
    """The block of keys on its plate and, on a plate of its own to the right, the ball. They lie on the desk without a tray."""
    wide, high = KEY_SHEET
    keys, ball, look = Parts(), Parts(), plain(HOUSING)
    keys.prism(KEY_PLATE, lambda p, x: (x, p[0], p[1]), KEY_PLATE_WIDE, look)
    radar_keys(keys, SHEETS, KeyPicture(left=0.0, wide=wide / 10, size=(wide, high), rows=key_rows()))
    ball.prism(BALL_PLATE, lambda p, x: (x, p[0], p[1]), BALL_PLATE_WIDE, look)
    ball_and_dial(ball, 1, BLACK)
    ball = ball.soup()
    ball = ball.only(ball.corners[..., 0].max(1) < BALL_PLATE_WIDE[1] + NEEDLE)  # but for the dial behind the keys, which is not here
    aside = Soup(ball.corners + BALL_ASIDE, ball.normals, ball.material, ball.paint, ball.uv)
    one = join([keys.soup(), aside])
    return join([one.placed(facing(FRAME, *row)) for row in RADAR_KEYBOARDS])


def build_radar_monitors():
    one, places = radar_monitor(DEVICE_PAINTS), [monitor_place(FRAME, MONITORS, name) for name in DEEP_RADARS]
    feet = [foot_of(FRAME, place, (RADAR_FOOT_HEAD, RADAR_FOOT), TROUGH, CONSOLE) for place in places]
    return join([*(one.placed(place) for place in places), *feet])


def build_flat_screens(cut):
    """The author's flat screens, closed behind, on their feet."""
    made = [finish(*of_the_author(cut, "flat screens")), *blocks("flat screens"), *info_keys(cut)]
    for name, (low, high) in FLAT_BACKS.items():
        back = Parts()
        back.box(low, high, plain(HOUSING))
        if name in PLATE_HOLES:
            sheet_of(back, PLATE_HOLES[name], PLATE_HOLE_BEFORE, CONSOLE)
        made.append(back.soup().placed(monitor_place(FRAME, MONITORS, name)))
    for name, (into, half, stands) in FLAT_FEET.items():
        made.append(foot_of(FRAME, monitor_place(FRAME, MONITORS, name), (into, half), stands, CONSOLE))
    return join(made)


def info_keys(cut):
    """The keys under the information screens, on the bars that DN has for them."""
    corners, _ = cut.part("flat screens")
    for name, number in KEY_BARS.items():
        place = monitor_place(FRAME, MONITORS, name)
        own = place.own(corners[cut.pictured("flat screens", number)]).reshape(-1, 3)
        if not len(own):  # none is seen when the winding is left as it is
            continue
        (x0, _, z0), (x1, front, z1) = own.min(0), own.max(0)
        keys, (wide, high) = Parts(), BAR_KEY
        for x, z in BAR_KEYS:
            x, z = x0 + x * (x1 - x0), z0 + z * (z1 - z0)
            sheet_of(keys, (x - wide / 2, z - high / 2, x + wide / 2, z + high / 2), front + 0.0006, BAR_KEY_PAINT)
        yield keys.soup().placed(place)


def case_slits():
    """Four dark slits in the front of the computer case."""
    (x, y), bearing = CASE_FRONT
    made, (half, thick, paint) = Parts(), CASE_SLIT
    for z in CASE_SLITS:
        sheet_of(made, (-half, z - thick, half, z + thick), 0.0010, paint)
    return made.soup().placed(facing(FRAME, (x, y, 0.0), bearing))


def door_joints():
    """One dark strip before each door joint that shows only in part."""
    foot, head = JOINT_Z
    for (x, y), bearing in JOINTS:
        made = Parts()
        sheet_of(made, (-JOINT_HALF, foot, JOINT_HALF, head), 0.0010, BLACK)
        yield made.soup().placed(facing(FRAME, (x, y, 0.0), bearing))


def blocks(group):
    return [block_under(FRAME, (middle, half, heights), bearing, CONSOLE) for middle, half, heights, bearing in BLOCKS[group]]


def build_thermostat():
    """The thermostat under the supervisor's desk, and the fire alarm on the wall of the stair, which the author keeps in one group with it."""
    where, body, display = THERMOSTAT
    made = Parts()
    made.box(*body, plain("#D9DAD8"))
    sheet_of(made, display, 0.0006, "#8E9AA6")
    wall, body = ALARM
    alarm = Parts()
    alarm.box(*body, plain(RED))
    alarm.box(*ALARM_BAR, plain(BLACK))
    sheet_of(alarm, ALARM_FIELD, body[1][1] + 0.0006, "#72797B")
    x, z, radius = ALARM_DISC
    disc(alarm, (x, z), radius, body[1][1] + 0.0006, WHITE)
    return join([made.soup().placed(facing(FRAME, *where)), alarm.soup().placed(facing(FRAME, *wall))])


def build_kitchen_microwave(cut):
    """The microwave with a plain handle in place of the author's: a dark bar on two feet."""
    handle, (((x0, y0, z0), (x1, y1, z1)), *feet), b = Parts(), MICROWAVE_HANDLE, MICROWAVE_BAR_BEVEL
    section = ((x0, y0), (x0, y1 - b), (x0 + b, y1), (x1 - b, y1), (x1, y1 - b), (x1, y0))
    handle.loft([[(x, y, z) for x, y in section] for z in (z0, z1)], plain(DARK))
    for low, high in feet:
        handle.box(low, high, f"cab_metal {METAL}")
    return join([build_microwave(FRAME, cut, MICROWAVE, METAL), handle.soup().placed(facing(FRAME, (0, 0, 0), MICROWAVE.bearing))])


def build_telephone(cut):
    """The author's red telephone, cut down, without what of its body lies hidden under the plate of the dial."""
    corners, looks = cut.part("red telephone")
    plate = corners[cut.pictured("red telephone", DIAL_PLATE)]
    if len(plate):  # not seen when the winding is left as it is
        normal = normalised(np.cross(plate[0, 1] - plate[0, 0], plate[0, 2] - plate[0, 0]))
        place, (part, (low, high)) = looking(plate.mean((0, 1)), normal), UNDER_PLATE
        half = part * np.abs(place.own(plate)).max((0, 1))
        hidden = inside(corners, place, ((-half[0], low, -half[2]), (half[0], high, half[2])))
        hidden &= looks == plain(RED)
        corners, looks = corners[~hidden], looks[~hidden]
    return finish(corners, looks, CUT_TO["red telephone"])


def build_all_lamps():
    """The lamps, each with a neck as long as it is from its lens to the rail."""
    return join([build_lamps((row,), (RAIL - row[2]) / -row[5], CONSOLE) for row in LAMPS])


def shell_corners(corners, looks):
    """Which faces of a chair's seat and back are the lower corners of the back's shell: they lie so low that build_chairs takes them for the seat."""
    return np.char.startswith(looks, plain(HOUSING)) & (corners[..., 2].max(1) < SEAT_TOP)


class WithoutCorners:
    """The cut as build_chairs reads it, without the shell's lower corners: rounded with the seat they come apart from the shell."""

    def __init__(self, cut):
        self.cut = cut

    def part(self, name, member, whole):
        corners, looks = self.cut.part(name, member, whole=whole)
        kept = ~(whole & shell_corners(corners, looks))
        return corners[kept], looks[kept]


def build_all_chairs(cut):
    """The chairs, all copies of one, the collars at the feet of their posts, and the lower corners of their backs."""
    corners, looks = cut.part("chairs", CHAIR.member, whole=True)
    mine = shell_corners(corners, looks)
    low = finish(corners[mine], looks[mine])
    backs = [low.turned(turned, CHAIR.middle, (x, y, floor)) for x, y, turned, floor in CHAIRS]
    master = replace(CHAIR, most=CHAIR.most - int(mine.sum()))  # the corners count as a part of the back
    return join([build_chairs(FRAME, WithoutCorners(cut), master, CHAIRS), chair_collars(CHAIRS, HOUSING), *backs])


# ================================================================ the whole
def build_devices(cut):
    """Every group of devices that is built anew, by its name."""
    keyboards = build_keyboards_and_mice(FRAME, cut, COMPUTER_KEYS, SHEETS, CUT_TO["keyboards and mice"])
    radio = [build_radio(FRAME, RADIO, RADIO_FOOT, DEVICE_PAINTS), block_under(FRAME, RADIO_BLOCK, RADIO[1][0], CONSOLE)]
    flight = [finish(*cut.part("flight data keyboard")), build_flight_keyboard(FRAME, FLIGHT_KEYBOARD, WHITE)]
    return {
        "voice panels": build_voice_panels(cut),
        "consoles": build_consoles(cut),
        "radar monitors": build_radar_monitors(),
        "office monitors": build_office_monitors(FRAME, OFFICE, (), OFFICE_SHAPE, DEVICE_PAINTS),
        "flat screens": build_flat_screens(cut),
        "radar keyboards": build_radar_keyboards(),
        "flight data keyboard": join(flight),
        "keyboards and mice": keyboards,
        "jack panels": build_jack_panels(),
        "knob units": build_knob_units(),
        "emergency radio": join(radio),
        "strip printer": join([finish(*cut.part("strip printer")), build_printer(FRAME, PRINTER, TROUGH, SHEETS, DEVICE_PAINTS)]),
        "microwave": build_kitchen_microwave(cut),
        "red telephone": build_telephone(cut),
        "thermostat": build_thermostat(),
        "lamps": build_all_lamps(),
    }


def build(cut, leave_out_side):
    """Every group of the cab as finished triangles, by its name, and the picture of each monitor by its own."""
    made = build_devices(cut) | {"room": build_room(cut), "chairs": build_all_chairs(cut)}
    made |= {"light gun": build_light_gun(cut), "sill": build_sill(leave_out_side), "ceiling": build_ceiling(cut)}
    for name in cut.names:
        if name not in made and name != "tracks":
            made[name] = join([finish(*of_the_author(cut, name), CUT_TO.get(name)), *(blocks(name) if name in BLOCKS else ())])
    made |= {name: without_crumbs(made[name]) for name in ("red telephone", "coffee machine")}
    made["cupboards"] = join([made["cupboards"], case_slits(), *door_joints()])
    standing = [soup for name, soup in made.items() if name not in ("chairs", "lamps", "ceiling", "light gun", "sill")]
    made["room"] = join([made["room"], *pegs(join(standing))])
    monitors = {name: build_monitor(FRAME, MONITORS, name, WHITE) for name in MONITORS}
    return {name: laid(louvred(without_needles(once(soup))), TILES) for name, soup in made.items()}, monitors


def without_needles(soup):
    """The triangles but for those narrower than NEEDLE."""
    long = np.linalg.norm(np.roll(soup.corners, -1, 1) - soup.corners, axis=2).max(1)
    return soup.only(2 * area(soup.corners) / long > NEEDLE)


def shade(cab, others):
    """The corner shading of the cab. The fronts of the cases, and the stair's wall with its door, are shaded as if nothing flat lay on them.

    A corner of such a sheet that a panel covers is dark, and would draw a wedge from under its edge. others are the corners of the monitors.
    """
    shading = corner_shading(cab, others, tuple(MONITORS))
    front, flat = np.zeros(len(cab), bool), np.zeros(len(cab), bool)
    for _, mine in fronts_of(cab.corners):
        front |= mine & (cab.paint == CONSOLE)
    middle, bearing, (x, z) = WALL_DOOR
    door, reach = facing(FRAME, middle, bearing), WALL_DOOR_THICK + 2 * WALL_DOOR_LOCK[3]
    front |= (np.abs(door.own(cab.corners)[..., 1]).max(1) < PLANE_OFF) & (cab.paint == STAIR)
    for place, room in (*rooms(), (door, ((-x - PLANE_OFF, -PLANE_OFF, -z - PLANE_OFF), (x + PLANE_OFF, reach, z + PLANE_OFF)))):
        flat |= inside(cab.corners, place, room)
    about = np.concatenate([cab.corners[~front & ~flat], others])
    shading[front] = corner_shading(cab.only(front), about, tuple(MONITORS))
    return shading


# ================================================================ gates
def things():
    """What gate 13 counts: the place of each thing and, in its own axes, two corners of the box that some part of it fills."""
    ring, lens = np.array(FOOT_RING_BOX[:3]) / 2, np.array([LAMP_BODY[-2][1], 0.0, LAMP_BODY[-2][1]])
    office = (-OFFICE_OUTER[0], HUMP_BACK, -OFFICE_OUTER[1]), (OFFICE_OUTER[0], OFFICE_DEPTHS[1], OFFICE_OUTER[1])
    radar = (RADAR_OUTER[0], RADAR_DEPTHS[0], RADAR_OUTER[1]), (RADAR_OUTER[2], RADAR_DEPTHS[1], RADAR_OUTER[3])
    voice = (VOICE_OUTER[0], VOICE_DEPTHS[0], VOICE_OUTER[1]), (VOICE_OUTER[2], VOICE_DEPTHS[2], VOICE_OUTER[3])
    keys = (KEY_PLATE_WIDE[0], KEY_PLATE[-1][0], 0.0), (BALL_PLATE_WIDE[1] + BALL_ASIDE[0], KEY_PLATE[0][0], BALL[2] + BALL_HIGH)
    jack = (JACK_BODY[0][0], JACK_DEPTHS[0], JACK_BODY[1][1]), (JACK_BODY[3][0], JACK_BLOCK[1][1] + JACK_KNOB[3], JACK_BODY[0][1])
    return {
        "chairs": [(Place((x, y, FOOT_RING_BOX[3]), np.eye(3)), (-ring, ring)) for x, y, *_ in CHAIRS],
        "lamps": [(along(row[:3], row[3:]), (-lens, lens)) for row in LAMPS],
        "radar keyboards": [(facing(FRAME, *row), keys) for row in RADAR_KEYBOARDS],
        "office monitors": [(monitor_place(FRAME, MONITORS, name), office) for name in OFFICE],
        "radar monitors": [(monitor_place(FRAME, MONITORS, name), radar) for name in DEEP_RADARS],
        "voice panels": [(place, voice) for place in voice_places()],
        "jack panels": [(facing(FRAME, *row), jack) for row in JACKS],
    }


def gate_microwave(report, model):
    """Nothing on the microwave is so long and thin that it breaks into dashes from the eye."""
    low, high = np.array(MICROWAVE.body)
    mine = inside(model.corners, facing(FRAME, (0, 0, 0), MICROWAVE.bearing), (low - 0.005, high + [0.005, 0.06, 0.005]))
    faces = model.corners[mine]
    long = np.linalg.norm(np.roll(faces, -1, 1) - faces, axis=2).max(1)
    report.at_least("20 faces of the microwave", len(faces), 18)
    report.at_most("20 of them longer than 0.1 m and thinner than 2 mm", int(((long > DASH_LONG) & (2 * area(faces) / long < DASH_THIN)).sum()), 0)


def fronts():
    """What gate 5 looks at: the carpet, the ceiling, and the fronts under the desk on bearing 94."""
    out = ray(FRAME, 94, 0)
    return (
        ("straight down at 0, 0", (0, 0, EYE), (0, 0, -1), "carpet", lambda p: p[2], 0.0, 0.005),
        ("straight up at 0, 0", (0, 0, EYE), (0, 0, 1), "ceiling", lambda p: p[2], CEILING[2], 0.005),
        ("outward on bearing 94", (0, 0, 0.6), out, "cab_plain", lambda p: math.hypot(p[0], p[1]), FRONT_94, 0.02),
    )


def gate_wall(report, model):
    """Every corner inside the leaning wall under our glass, which gate_place takes for upright."""
    p = model.corners.reshape(-1, 3)
    p = p[(p[:, 2] >= WALL_FOOT) & (p[:, 2] <= GLASS.foot[0])]
    gap = GLASS.foot[1] + GLASS.lean * (p[:, 2] - GLASS.foot[0]) - half_widths(FRAME, p).max(1)
    report.at_least("9 nearest to our wall under the glass", gap.min(), WALL_CLEAR - 1e-4)
    if gap.min() < WALL_CLEAR:
        report.note("9 where at the wall", np.round(p[np.argsort(gap)[:12]], 3).tolist())


def gate_corner_sight(report, probe):
    """How far down the controller sees over the sill on a bearing that is no side's middle, which gate_sight cannot ask."""
    downs = np.arange(5.0, 20.0, 0.01)
    met = next((d for d in downs if probe.hit((0, 0, EYE), ray(FRAME, CORNER_BARE, -d)) is not None), 99.0)
    report.near(f"10 lowest free ray on bearing {CORNER_BARE:.0f}, degrees down", met - 0.01, CORNER_FREE, 0.15)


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
    gate_place(report, model, FRAME, GLASS, ROOM)
    gate_wall(report, model)
    gate_sight(report, probe, FRAME, LONG_BARE, LONG_FREE)
    gate_sight(report, probe, FRAME, SHORT_BARE, SHORT_FREE)
    gate_corner_sight(report, probe)
    gate_monitors(report, probe, FRAME, MONITORS, FREE_ONE)
    gate_things(report, model, things())
    gate_microwave(report, model)
    gate_light(report, model, tuple(MONITORS))
    gate_shading(report, model, paints, PICTURED)
    gate_pictures(report, np.load(out / "cab-photos.npz"), READ, ())
    here = Path(__file__).resolve()
    files = (here, here.with_name("cab_cut.py"), REPO / "scenery" / "KSJC" / "manifest.json")
    gate_words(report, model, {*MATERIALS, *MONITORS, *SCREEN_PICTURES}, out / NAMES, files)
    report.write(out / "cab_measures.json")
    return report


# ================================================================ stills (brief, "Stills")
LOW_SUN = views.turn_of(255, AXIS), 6
VIEWS = {
    "01_opens_day": seen(FRAME, 336.6, -4, 60),
    "01_opens_low": seen(FRAME, 336.6, -4, 60, light=LOW_SUN),
    "01_opens_night": seen(FRAME, 336.6, -4, 60, night=True),
    "01b_runways_day": seen(FRAME, 48, -4, 60),
    "01b_runways_night": seen(FRAME, 48, -4, 60, night=True),
    "02_desk_day": seen(FRAME, 80, -27, 60),
    "02_desk_night": seen(FRAME, 80, -27, 60, night=True),
    "06_chair": close(FRAME, (0.10, -1.10, 1.26), (1.02, -0.64, 0.5), 55, (1000, 1000)),
    "07_radar_desk": close(FRAME, (1.20, 0.10, 1.75), (2.90, 0.10, 0.95), 70),
    "08_supervisor": close(FRAME, (-0.60, 0.10, 1.90), (-2.20, -0.10, 0.85), 75),
    "09_kitchen": close(FRAME, (0.30, 1.20, 1.80), (-0.60, 3.00, 0.80), 85),
    "10_corner_049": close(FRAME, (1.00, -1.00, 1.80), (2.50, -2.40, 0.95), 75),
    "10b_corner_319": close(FRAME, (0.90, 1.20, 1.80), (2.20, 2.50, 0.90), 75),
    "12_plan": from_eye(FRAME) | {"eye": (0, 0, 2.7), "yaw": 0, "pitch": -90, "flat": 8.0, "size": (2000, 2000)},
}
VIEWS |= {f"03_turn_{(4 + 30 * k):03d}": seen(FRAME, 4 + 30 * k, -12, 62, (1200, 800)) for k in range(12)}
VIEWS |= {"03_turn_214_night": VIEWS["03_turn_214"] | {"night": True}}  # the shading of the stair's walls without the shadows of our posts
VIEWS |= {f"04_down_{b:03d}": seen(FRAME, b, -50, 80, (1200, 900)) for b in (0, 90, 180, 270)}
# Every device from half a metre: an eye and what it looks at.
NEAR = {
    "consoles_357": ((2.35, 0.62, 1.50), (2.83, 0.62, 1.09)),
    "consoles_019": ((2.35, -0.78, 1.50), (2.83, -0.78, 1.09)),
    "corner_055": ((1.72, -2.12, 1.45), (2.04, -2.50, 1.09)),
    "corner_068": ((1.40, -2.20, 1.50), (1.62, -2.72, 1.09)),
    "corner_075": ((1.14, -2.40, 1.45), (1.18, -2.85, 1.09)),
    "console_110": ((-0.80, -2.25, 1.55), (-0.78, -2.80, 1.10)),
    "console_163": ((-2.25, -1.12, 1.55), (-2.82, -1.12, 1.08)),
    "supervisor": ((-1.35, -0.03, 1.50), (-1.90, -0.03, 1.06)),
    "lights": ((-1.35, 0.60, 1.25), (-1.89, 0.57, 1.03)),
    "radar_002": ((2.10, 0.02, 1.38), (2.60, 0.02, 1.08)),
    "radar_keys": ((2.20, -0.10, 1.38), (2.45, -0.10, 0.93)),
    "radar_044": ((2.02, -1.72, 1.35), (2.42, -2.02, 1.12)),
    "info_032": ((2.15, -1.42, 1.35), (2.70, -1.42, 1.05)),
    "voice_089": ((0.23, -2.12, 1.40), (0.23, -2.68, 1.08)),
    "info_119": ((-1.06, -2.00, 1.35), (-1.20, -2.54, 1.12)),
    "clearance": ((-1.26, -1.92, 1.32), (-1.61, -2.35, 1.10)),
    "radar_137": ((-1.68, -1.72, 1.35), (-2.05, -2.10, 1.08)),
    "voice_144": ((-1.95, -1.44, 1.40), (-2.30, -1.88, 1.08)),
    "flow_151": ((-2.18, -1.12, 1.35), (-2.59, -1.68, 1.08)),
    "flight_keys": ((-1.80, -1.05, 1.30), (-2.25, -1.05, 0.78)),
    "flow_261": ((-0.60, 2.10, 1.35), (-0.60, 2.68, 1.05)),
    "flow_301": ((1.10, 2.20, 1.35), (1.42, 2.66, 1.06)),
    "microwave": ((-1.30, 2.10, 0.90), (-1.35, 2.75, 0.66)),
    "coffee": ((-1.85, 1.95, 1.30), (-2.22, 2.40, 1.04)),
    "telephone": ((1.45, 2.10, 1.35), (1.84, 2.50, 0.96)),
    "copier": ((1.75, 1.85, 1.45), (2.15, 2.25, 1.08)),
    "knob_unit": ((2.10, 1.68, 1.32), (2.45, 2.02, 0.99)),
    "printer": ((2.12, 1.45, 1.35), (2.66, 1.50, 1.02)),
    "time_stamp": ((1.66, -1.74, 1.30), (1.97, -2.08, 0.97)),
    "jacks_076": ((1.24, -1.90, 0.72), (1.24, -2.35, 0.80)),
    "jacks_144": ((-1.70, -1.45, 0.72), (-2.03, -1.87, 0.80)),
    "alarm": ((-1.45, 0.30, 1.15), (-1.55, 0.78, 0.92)),
    "binders": ((1.75, 1.75, 0.90), (2.15, 2.25, 0.60)),
    "extinguisher": ((-1.55, -0.60, 0.95), (-2.00, -0.46, 0.68)),
    "lamp": ((0.35, 0.10, 2.95), (0.04, 0.44, 3.42)),
    "wall_door": ((-1.90, 0.98, 1.30), (-2.55, 1.74, 0.62)),
    "computer": ((2.20, 1.10, 1.30), (2.54, 1.62, 1.04)),
    "chair_back": ((0.275, -0.554, 0.42), (0.773, -0.662, 0.72)),  # a lower corner of its shell, from behind and below
}
VIEWS |= {f"14_near_{name}": close(FRAME, eye, target, 62, (900, 700)) for name, (eye, target) in NEAR.items()}
VIEWS |= {f"05_up_{b:03d}": seen(FRAME, b, 30, 80, (1200, 900)) for b in (48, 228)}
VIEWS |= {f"11_outside_{b:03d}": outside(FRAME, b, 40.0, EYE) for b in (20, 110, 200, 290)}
VIEWS |= {f"11_outside_{b:03d}_night": outside(FRAME, b, 40.0, EYE, night=True) for b in (20, 110, 200, 290)}
VIEWS |= {"11_outside_far": outside(FRAME, 48, 300.0, 50.0 - CARPET_HEIGHT)}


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
    write_model(join(groups.values()), monitors, out)


def write_model(cab, monitors, out):
    """Paints, shades and exports the cab and its monitors."""
    paints = sorted(set(cab.paint[np.isin(cab.material, ("cab_plain", "cab_metal"))].tolist()))
    (out / "cab_paints.json").write_text(json.dumps(paints), encoding="utf-8")
    images = draw_images(dict(np.load(out / "cab-photos.npz")))
    made = [to_object("cab", cab, shade(cab, join(monitors.values()).corners), images, PAINTWORK)]
    made += [to_object(name, soup, np.ones((len(soup), 3)), images, PAINTWORK) for name, soup in monitors.items()]
    glb.export(made, out / "cab.glb")
    glb.slim(out / "cab.glb", plain=("cab_plain", "cab_metal"))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--views", default="")
    parser.add_argument("--tower", type=Path, default=REPO / "scenery" / "KSJC" / "tower.glb", help="our tower in the stills, with its second glass")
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
        render(path, out, wanted.views.split(","), Stage(FRAME, wanted.tower.resolve(), TOWER_AXIS, tuple(MONITORS), VIEWS))
    if wanted.install:
        if report.failed:
            raise SystemExit("not installed: a gate failed")
        install(path, report, MOD, FRAME)
        report.write(out / "cab_measures.json")
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
