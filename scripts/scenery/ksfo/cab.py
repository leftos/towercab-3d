"""Builds KSFO's tower cab from what cab_cut.py left of DN's: tower cab by DN, cut, repainted and fitted into the measured tower.

Run it through scripts/scenery/blender-job.ps1, after cab_cut.py has written cab-cut.npz to the same --out, and with cab-names.txt laid beside it.
The numbers are the brief's, docs/modelling/briefs/ksfo-cab.md: D is measured on DN's file, T is our tower's, W is worked out from the two, C is
chosen there.
Cab coordinates are metres, Z up from the carpet, with the origin on the cab's axis and +X on compass bearing 325.7.
The GLB keeps these axes, but its origin is the tower's, 5.6 m away: `make` moves the finished cab there, and `read` takes the move back for the
gates.

Built here: the shelf between his room and our glass, the ceiling with its closing strip, the lining's back that closes the room all round, the
stair's floor, the chairs, the microwave, the fire alarm, the pulls of the louvred panels, what closes the counter round the sink, and every device in
the tables below with what holds it. All else is DN's, cut. Every picture is drawn here but one, the photo of the surface keyboard. The screens are
all that gives light.

--no-build --install puts the measured GLB into scenery/KSFO, after tower.py has put the tower there.
"""

import argparse
import ast
import json
import math
import struct
import sys
from dataclasses import dataclass, replace
from itertools import pairwise
from pathlib import Path

import numpy as np

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
from common import glb, measure, textures, views
from common.cab_devices import (
    BALL,
    BALL_HIGH,
    BALL_PLATE,
    BALL_PLATE_WIDE,
    IN_PICTURES,
    KEY_PLATE,
    KEY_PLATE_WIDE,
    KEY_ROWS,
    LAMP_BODY,
    WIDE_KEYS,
    WIDE_ROW,
    Chair,
    DevicePaints,
    KeyPicture,
    Microwave,
    RadarKeyboards,
    block_under,
    build_chairs,
    build_flight_keyboard,
    build_lamps,
    build_microwave,
    build_radar_keyboards,
    chair_collars,
    framed,
    key,
    small_screen,
)
from common.cab_gates import (
    Glass,
    Limits,
    Mod,
    Openings,
    Probe,
    Room,
    Runway,
    Stage,
    close,
    from_eye,
    gate_closed,
    gate_faces,
    gate_joints,
    gate_light,
    gate_materials,
    gate_monitors,
    gate_pictures,
    gate_place,
    gate_runways,
    gate_shading,
    gate_sight,
    gate_size,
    gate_things,
    gate_winding,
    gate_words,
    install,
    joints_of,
    outside,
    render,
    seen,
    tower_in_cab,
    write_images,
)
from common.cab_parts import (
    GRAIN,
    Cut,
    Frame,
    Paintwork,
    Parts,
    Place,
    along,
    area,
    boxed,
    build_carpet,
    ceiling_and_strip,
    corner_bearings,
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
    on_ring,
    once,
    pegs,
    plain,
    plates_round,
    ray,
    shared_parts,
    shelf_between,
    to_hex,
    to_object,
    tree_of,
    upright_face,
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
    draw_info,
    draw_lights,
    draw_pictures,
    draw_screens,
    draw_tiles,
    fitted,
    monitor_place,
    picture_over,
    picture_place,
    waves,
)
from common.mesh import normalised

# ================================================================ place
AXIS = 325.7  # bearing of +X (C)
EYE = (-0.543, -2.132, 1.57)  # the controller's: 2.2 m from the axis on bearing 70 (owner), 63.0 m above the ground
CARPET_HEIGHT = 61.43  # above the tower's ground (C)
TOWER_AXIS, TOWER_OFF = 118, 5.6  # bearing of the tower model's own +X, and how far along it the cab's axis stands from its origin (T)
SIDES = tuple(range(13, 360, 15))  # bearings of the middles of our tower's sides, all equally far from the axis (T)
ROOM_SIDES = tuple(range(13, 360, 45))  # and those of his room's (D)
FRAME = Frame(AXIS, EYE, CARPET_HEIGHT, SIDES, (0.0,) * len(SIDES))
HIS_ROOM = Frame(AXIS, EYE, CARPET_HEIGHT, ROOM_SIDES, (0.0,) * len(ROOM_SIDES))
CAB_FROM_TOWER = TOWER_OFF * ray(FRAME, TOWER_AXIS, 0)  # the cab's axis from the tower's origin, in cab coordinates: how far the GLB is moved

# ================================================================ the mod folder (brief, "Place")
VERSION, OTHERS_VERSION = "1.1.1", "1.1.1"  # with the cab, and what the newest of the airport's other scripts gives
AUTHOR = "TowerCab 3D. Tower cab by DN"
ENTRY = {
    "id": "cab",
    "role": "cab",
    "author": "DN",
    "modelFile": "cab.glb",
    "scale": 1,
    # The tower's own place. The app sets each model on the ground under its origin, so only from here do both stand on the same.
    "position": {"lat": 37.6159081, "lon": -122.3838381, "height": CARPET_HEIGHT, "rotation": AXIS},
}
MOD = Mod(REPO / "scenery" / "KSFO", "KSFO", ENTRY, VERSION, OTHERS_VERSION, AUTHOR, camera_height=62)

# ================================================================ our tower round it (T)
GLASS = Glass(foot=(0.87, 5.314), lean=0.4663, head=3.37)
JOINT_PAINT = "dark_gap"  # the material of the joints between its panes

# ================================================================ shelf, ceiling and what closes the room (brief, "Refitting")
# The shelf's section: half width and height of its inner foot, outer foot, outer head and inner head. The inner edge follows his eight sides, the
# outer one our 24.
SHELF = ((4.20, 0.83), (5.29, 0.83), (5.308, 0.89), (4.20, 0.89))
SHELF_BEVEL = 0.005  # of its inner top edge
CEILING, STRIP_FOOT = (6.33, 3.42), (6.45, 3.35)  # half width and height of the ceiling's edge, and of where the strip that falls from it ends
TOP = 3.45  # nothing of the cab is higher
STAIR_FLOOR = -2.20  # 0.10 m over our deck
ROOM = Room(wall=5.29, sill=(SHELF[2][1], SHELF[2][0]), ceiling=CEILING[1], top=TOP)
# The back of the lining: for each side of his room its half width, a few millimetres behind his front (D), or behind the shelf's inner edge where
# he has none. From the stair's floor to just under his lining's top; there a level cap runs out into the shelf (C).
LINING = {13: 4.084, 58: 4.034, 103: 4.069, 148: 4.009, 193: 4.074, 238: 4.205, 283: 4.205, 328: 4.044}
LINING_TOP, LINING_CAP = 0.866, 0.25  # height of the cap, and metres it runs out
# His ledge ends short of his lining. A level strip so many metres wide lies just under it before every side that has one (D).
LEDGE_SIDES, LEDGE_UNDER, LEDGE_WIDE = (13, 58, 103, 148, 193, 328), 0.376, 0.30
LINING_FRAME = Frame(AXIS, EYE, CARPET_HEIGHT, ROOM_SIDES, tuple(a - LINING[ROOM_SIDES[0]] for a in LINING.values()))
LOOSE_SHEET = (-2.06, -4.11, 0.60), (-1.82, -3.89, 0.875)  # two corners of the box of a thin sheet that stands loose at the corner on 80.5 (D)
# Bits of the desks and of the parapet's cap that his file paints pale, two corners of the box of each: they get the granite round them (D).
SCRAPS = (
    ((2.02, 2.86, 1.15), (2.06, 2.91, 1.16)),
    ((1.404, -3.519, 0.735), (1.429, -3.487, 0.738)),
    ((3.445, -1.638, 0.739), (3.471, -1.620, 0.742)),
    ((-3.846, -0.859, 0.738), (-3.567, -0.840, 0.741)),
    ((3.551, -0.715, 0.736), (3.830, -0.700, 0.738)),
)
LEFT_OUT = 73  # the side of the shelf that --leave-out-shelf-side leaves out: before the eye, where one looks down on it

# ================================================================ column and uprights (D)
COLUMN = (-0.96, -0.81, 1.336), (0.90, 1.06, 3.43)  # two corners of the box in which its faces lie whole, over its base
# The three uprights by their bearing: middle of the face toward the room, the bearing that looks to, how wide and how deep. They are new: his were
# made of loose strips, and two of them reach past the plane at which his walls are cut off.
UPRIGHTS = {
    204: ((-2.336, 3.5475), 15.7, 0.773, 0.35),
    248: ((0.951, 3.8455), 56.2, 0.775, 0.37),
    304: ((3.860, 1.6325), 114.2, 0.773, 0.45),
}
UPRIGHT_ROOM = 0.006  # metres round each new one within which his goes
# The slats round the column's base leave slits, through which one sees the far side of the room from desk height. For each side how far from the
# axis the grooves between them lie (D), then from which height to which a dark face closes them, and how far behind that stands (C).
BASE_GROOVES, BASE_BACK = {13: 0.558, 103: 0.741, 193: 0.967, 283: 0.847}, (0.110, 1.315, 0.0015)
COLUMN_LOOK = 250, 2.60, 1.41  # bearing and height of a level ray from over the eye, and how far away it meets the column (W)

# ================================================================ the mod's other script, against which the eye is held
TOWER_SCRIPT, FROM_TOWER = "tower.py", ("AXIS", "LATITUDE", "LONGITUDE", "EYE", "CAB_OFFSET", "CAMERA", "LID_HEIGHT", "LID_OUT")
EARTH, FLATTENING = 6_378_137.0, 0.00669437999014  # half the longer axis of WGS 84, metres, and its eccentricity squared

# ================================================================ what the eye sees (brief, gates 5 to 8, 10, 23 and 25)
OPENINGS = Openings(
    down=13.0,
    down_beside=25.0,
    free=(-4.5, 9.5),
    up=24.0,
    lowest=1.60,
    beside=((0.96, -2.13), (-2.04, -2.13), (-2.30, 1.50)),
    bearings=((292, 359), (0, 213)),
)
SIGHT = {13: 10.1, 58: 12.15, 103: 11.55, 148: 8.7}  # how far down one sees over the shelf on these sides, degrees (W)
RUNWAY_ENDS = {  # bearing and metres of both ends from the cab's axis, from src-tauri/resources/runways.csv (W)
    "1L/19R": ((168.50, 779), (44.03, 1748)),
    "1R/19L": ((166.38, 1037), (48.21, 1985)),
    "10L/28R": ((330.19, 1640), (96.38, 2377)),
    "10R/28L": ((328.58, 1225), (101.53, 2321)),
}
JOINTS_HIDE = {"1L/19R": 2, "1R/19L": 1, "10L/28R": 2, "10R/28L": 1}  # places on each that the joints of our tower cover (W)
RUNWAY_STEP, THRESHOLD_CLEAR = 20.0, 0.5  # metres between the places asked; degrees a threshold stands beside a joint at least
WRONG_JOINT = 328.5, 6.0  # where --joint-before-a-threshold puts one more: bearing and metres from the eye (brief, gate 18)

# ================================================================ the chairs: middle of the post, floor, bearing the sitter faces (D)
CHAIRS = ((1.945, -1.959, 0.0, 17.0), (-0.1125, -2.7493, 0.0, 55.5), (1.188, 1.8282, 0.0, 17.0), (3.0016, 0.5112, 0.0, 17.0))
MASTER = 0  # which of them is cut
FOOT_RING_BOX = (0.511, 0.511, 0.022, 0.233)  # its length, breadth and height, and the height of its middle over the floor
FOOT_RING_OFF = (-0.0095, 0.0251)  # X and Y of its middle from the post of the master
SEAT_TOP, SHELL_BEHIND = 0.71, 0.20  # the back's lower corners lie under this height, but farther behind the middle than the seat, metres (D)

# ================================================================ kitchen (D)
SINK_HOLE = (1.5025, 2.157), (1.795, 2.4105), (2.035, 2.1335), (1.742, 1.880)  # in the counter
SINK_PLATES, SINK_UNDER, SINK_BEYOND = 0.980, (0.020,) * 4, 0.020  # height of the plates round it; how far they reach under sink and counter (C)
SINK_LIFT = 0.002  # metres: its lip lay in the counter's own plane (C)
SINK_CASE = 0.785  # height of the foot of the case round the bowl: from outside one looks past the counter's open back under its top (C)
# The cut leaves slits as wide as a hair in the bowl. A sheet in its paint lies under it: how large, in parts of the hole, and metres below (C).
SINK_SHEET, SINK_SHEET_UNDER = 0.75, 0.002
MICROWAVE = Microwave(  # right, forward and up of the axis, as it looks to its bearing
    bearing=106.7,
    body=((0.030, -3.7808, 0.983), (0.630, -3.4730, 1.3126)),
    faces=(  # dark panel, window, display
        (0.047, 1.041, 0.613, 1.255, -3.4720, "#232426"),
        (0.111, 1.078, 0.461, 1.203, -3.4710, "#4A4D50"),
        (0.550, 1.214, 0.608, 1.240, -3.4710, "#4A4D50"),
    ),
    kept=-3.4718,
    feet=-3.4735,
)
# The portable radio: the bearing its front looks to, how far forward of the axis that lies, and the two speakers: right and up of their middles,
# radius, how far forward the rims lie on which their discs close his cones.
RADIO_FACES, RADIO_FRONT, SPEAKERS, SPEAKER = 109.13, -3.505, ((-0.007, 1.427), (0.390, 1.427)), (0.0785, -3.5012)
SPEAKER_SIDES = 16

# ================================================================ the fire alarm on the stair's parapet (D)
ALARM = (0.6406, 2.5528, 1.0322), 63.5
ALARM_BODY = (-0.0433, -0.003, -0.0563), (0.0433, 0.0192, 0.0563)  # two corners, right, forward from the wall and up
ALARM_PARTS = (  # two corners and paint: the dark bar, the handle's bar and its stem
    ((-0.0313, 0.018, 0.0170), (0.0313, 0.0227, 0.0300), "#232426"),
    ((-0.0313, 0.018, 0.0030), (0.0313, 0.0252, 0.0140), "#54575A"),
    ((-0.0080, 0.018, -0.0300), (0.0080, 0.0252, 0.0035), "#54575A"),
)
ALARM_DISC = 0.0, 0.0460, 0.0089  # the pale dial: right, up and radius

# ================================================================ louvred panels, and what the shapes of the devices share
PULL_OVER, PULL_NEAR, PULL_SIDES = 0.20, 0.06, 8  # metres: a panel's metal over this height is a pull, and so near together it is one of them
PULLS, PULL_BACK = 28, 0.022  # how many the fourteen panels have, and metres each runs back into the board, which stood up to 20 mm behind (D)
OVER = 0.0006  # metres a flat spot lies before the face it is painted on (C)
SQUARE = ((-1, -1), (1, -1), (1, 1), (-1, 1))
OVAL = tuple((math.cos(t), math.sin(t)) for t in np.radians(np.arange(8) * 45 + 22.5))

# ================================================================ the monitors (brief, "Monitors"; D)
# Middle; wide and high; the bearing it faces and how far it leans back, degrees. The one on 009 is let down by 0.015 onto the column's base.
MONITORS = {
    "monitor_009_info": ((0.427, -0.400, 1.538), (0.405, 0.323), (14.8, 0.0)),
    "monitor_013_surface": ((2.669, -2.918, 0.916), (0.417, 0.339), (193.1, 15.0)),
    "monitor_021_radar": ((2.286, -3.270, 0.953), (0.432, 0.324), (192.1, 15.0)),
    "monitor_028_taxi": ((1.892, -3.661, 0.877), (0.570, 0.341), (190.7, 6.4)),
    "monitor_050_info": ((0.379, -3.861, 0.914), (0.407, 0.325), (238.2, 7.5)),
    "monitor_057_radar": ((-0.107, -3.805, 0.952), (0.432, 0.324), (235.7, 7.8)),
    "monitor_062_cameras": ((-0.100, -0.922, 1.981), (0.673, 0.290), (10.7, -2.5)),
    "monitor_065_surface": ((-0.626, -3.837, 0.903), (0.417, 0.339), (238.1, 15.0)),
    "monitor_090_wind": ((-0.496, -0.724, 2.054), (0.415, 0.336), (91.7, -30.6)),
    "monitor_095_surface": ((-2.542, -3.089, 0.865), (0.421, 0.344), (283.4, 30.0)),
    "monitor_102_radar": ((-2.850, -2.697, 0.952), (0.432, 0.324), (283.1, 21.8)),
    "monitor_117_cameras": ((-3.354, -1.799, 0.617), (0.673, 0.290), (280.7, 12.5)),
    "monitor_128_info": ((-3.961, -1.227, 0.848), (0.409, 0.328), (328.3, 15.0)),
    "monitor_134_desk": ((-0.984, -0.205, 1.216), (0.429, 0.359), (104.9, 0.0)),
    "monitor_136_surface": ((-3.903, -0.701, 0.851), (0.419, 0.342), (328.2, 23.2)),
    "monitor_153_lights": ((-1.301, 0.172, 1.381), (0.442, 0.242), (104.7, 0.0)),
    "monitor_178_lights": ((-0.935, 0.585, 1.659), (0.442, 0.242), (191.1, 0.0)),
    "monitor_256_info": ((0.368, 1.007, 1.396), (0.407, 0.325), (283.2, -5.3)),
    "monitor_308_list": ((3.935, 1.265, 1.234), (0.413, 0.335), (133.0, 0.0)),
    "monitor_308_radar": ((3.903, 1.279, 0.849), (0.418, 0.341), (130.0, 19.1)),
    "monitor_315_flow": ((3.875, 0.716, 0.900), (0.570, 0.341), (147.9, 0.0)),
    "monitor_321_clearance": ((1.446, 0.131, 1.200), (0.380, 0.288), (223.7, -1.2)),
    "monitor_323_weather": ((3.867, 0.180, 0.878), (0.417, 0.339), (165.8, 15.0)),
    "monitor_340_radar": ((3.829, -0.998, 0.950), (0.432, 0.324), (145.7, 0.0)),
    "monitor_347_surface": ((3.867, -1.487, 0.917), (0.417, 0.339), (148.1, 15.0)),
    "monitor_353_info": ((3.777, -1.950, 0.887), (0.412, 0.331), (179.9, 23.8)),
    "monitor_354_taxi": ((0.498, -0.267, 2.060), (1.111, 0.614), (14.4, -1.8)),
}
FREE_ONE = "monitor_102_radar"  # nothing stands before it as seen from the eye
UNLIT = {  # the screens that are off: they are no monitors
    "unlit_166": ((-3.796, 1.423, 0.837), (0.413, 0.335), (346.8, 0.0)),
    "unlit_173": ((-3.641, 1.895, 0.915), (0.417, 0.339), (346.8, 15.0)),
    "unlit_220": ((-1.075, 3.745, 1.090), (0.417, 0.339), (55.0, 0.0)),
}
SCREENS = MONITORS | UNLIT


@dataclass(frozen=True)
class Housing:
    """A flat housing about the middle of its screen, in metres: right, forward and up."""

    outer: tuple  # left, foot, right and head of its front
    depths: tuple  # its back and its front
    hump: tuple  # left, foot, right and head of what stands out behind
    hump_back: float  # and how far back that reaches


@dataclass(frozen=True)
class Stand:
    """What holds a screen from below: an upright neck from inside its housing down to a plate, with an arm where it stands farther off."""

    into: tuple  # where the neck ends, forward and up of the screen's middle
    neck: tuple  # half its width and depth
    plate: tuple  # half the plate's width and depth, and how far forward of the neck its middle lies


HOUSINGS = {  # by shape (D)
    "radar": Housing((-0.235, -0.212, 0.235, 0.180), (-0.035, 0.004), (-0.218, -0.141, 0.218, 0.155), -0.077),
    "surface": Housing((-0.2245, -0.1860, 0.2245, 0.1860), (-0.039, 0.003), (-0.195, -0.082, 0.195, 0.147), -0.077),
    "info": Housing((-0.242, -0.201, 0.242, 0.201), (-0.045, 0.012), (-0.200, -0.140, 0.200, 0.160), -0.084),
    "wide": Housing((-0.302, -0.187, 0.302, 0.187), (-0.030, 0.004), (-0.150, -0.100, 0.150, 0.100), -0.062),
    "cameras": Housing((-0.350, -0.159, 0.350, 0.159), (-0.035, 0.003), (-0.210, -0.085, 0.210, 0.085), -0.061),
    "large": Housing((-0.564, -0.315, 0.564, 0.315), (-0.040, 0.003), (-0.469, -0.109, 0.469, 0.115), -0.074),
    "lights": Housing((-0.262, -0.162, 0.262, 0.162), (-0.045, 0.003), (-0.205, -0.110, 0.205, 0.110), -0.083),
    "desk": Housing((-0.235, -0.200, 0.235, 0.200), (-0.030, 0.005), (-0.120, -0.110, 0.120, 0.110), -0.045),
    "clearance": Housing((-0.229, -0.205, 0.229, 0.179), (-0.034, 0.008), (-0.130, -0.110, 0.130, 0.110), -0.050),
}
SHAPE_OF = {  # the housing of each kind of screen, then of the single ones that have another
    "radar": "radar",
    "surface": "surface",
    "weather": "surface",
    "wind": "surface",
    "list": "surface",
    "166": "surface",
    "173": "surface",
    "info": "info",
    "taxi": "wide",
    "flow": "wide",
    "cameras": "cameras",
    "lights": "lights",
    "desk": "desk",
    "220": "desk",
    "clearance": "clearance",
    "monitor_354_taxi": "large",
    "monitor_308_radar": "surface",
}
GROUP_OF = {  # the row of BUDGET for each kind, then for a single one that counts elsewhere
    "radar": "radars",
    **dict.fromkeys(("surface", "weather", "wind", "166", "173", "220"), "surface screens"),
    "info": "information screens",
    **dict.fromkeys(("taxi", "flow", "cameras"), "wide screens"),
    **dict.fromkeys(("desk", "clearance", "list", "lights", "monitor_308_radar"), "other screens"),
}
PALER = (  # whose housing is dark grey and not black (D)
    *("monitor_065_surface", "monitor_136_surface", "monitor_050_info", "monitor_128_info", "monitor_134_desk", "monitor_321_clearance"),
    "unlit_220",
)
GAP, BEZEL = 0.003, 0.003  # metres the frame stands clear of the picture, and its bevel (C)
VENTS, VENT_HIGH, VENT_WIDE = (-0.6, -0.2, 0.2, 0.6), 0.008, 0.55  # dark slits behind: heights and width as parts of the hump's, metres high (C)
RADAR_KEYS = (-0.020, -0.202, 0.095, -0.184), (-0.004, 0.018, 0.040, 0.062, 0.084), 0.0045  # the strip under a radar's picture; its keys (D, C)
INFO_KEYS = -0.1835, tuple(-0.120 + 0.030 * k for k in range(9)), (0.0095, 0.0060)  # the nine under an information screen: up, right, half a key

# ================================================================ what the devices are held by (brief, "Devices that hang in the air"; C)
# Whatever has a wall, the lining or the column behind it, is held by a level bar from inside its back to there: how far forward and up of its
# middle that begins, half its width and height.
SCREEN_BAR, VOICE_BAR, KNOB_BAR = ((-0.020, -0.140), (0.050, 0.025)), ((-0.090, -0.080), (0.060, 0.030)), ((-0.100, 0.0), (0.090, 0.050))
HIGH_BAR = (-0.040, 0.0), (0.100, 0.050)  # of the screens that hang on the column
SLIM_BAR, SLIM_ONES = ((-0.040, 0.0), (0.020, 0.020)), ("monitor_090_wind", "monitor_256_info")  # of those that one sees from the side
WALL_PLATE = 0.065, 0.055, 0.012  # half as wide and high, and as thick, as the plate on which a slim one ends
HIGH_ONES = ("monitor_354_taxi", "monitor_090_wind", "monitor_178_lights", "monitor_256_info", "monitor_009_info")
ON_ARMS = ("monitor_062_cameras", "monitor_153_lights")  # an arm of POLES holds these
BAR_INTO, REACH = 0.030, 0.90  # metres a bar goes into what holds it, and how far off that is looked for
POST = (0.015, 0.015)  # half as wide and as deep as a post
STANDS = {
    "monitor_134_desk": Stand((-0.036, -0.150), (0.050, 0.012), (0.100, 0.070, 0.010)),
    "unlit_220": Stand((-0.036, -0.150), (0.050, 0.012), (0.100, 0.070, 0.010)),
    "monitor_321_clearance": Stand((-0.040, -0.150), (0.050, 0.012), (0.100, 0.070, 0.010)),
    "monitor_117_cameras": Stand((-0.045, -0.060), (0.060, 0.014), (0.110, 0.050, 0.0)),
    "monitor_323_weather": Stand((-0.060, 0.0), POST, (0.050, 0.040, 0.0)),
    "monitor_308_list": Stand((-0.170, -0.050), POST, (0.050, 0.040, 0.0)),  # behind the radar under it
    "wind shear": Stand((-0.100, -0.150), (0.060, 0.020), (0.090, 0.040, 0.0)),
    "clock": Stand((-0.060, -0.010), POST, (0.045, 0.040, 0.0)),
    "knob unit": Stand((-0.075, -0.050), (0.110, 0.050), (0.130, 0.065, 0.0)),
}
PLATE_HIGH, PLATE_LESS = 0.010, 0.006  # metres a plate is high, and its upper edge is set in
ARM_FROM, ARM_HIGH, ARM_ENDS = 0.125, 0.030, 0.030  # a neck farther behind the picture than this gets an arm, so high, that ends so far behind it
# Poles with an arm: foot in the plan, heights of its two ends; heights of the arm and its end in the plan; how high a neck rises from there or None.
POLES = (
    ((0.877, 0.289), (1.336, 1.794), (1.655, 1.715), (0.862, 0.100), 1.800),  # the large plan
    ((-1.045, 0.318), (1.106, 1.564), (1.440, 1.500), (-1.150, 0.110), None),  # the taxiways' lights
    ((-1.5100, 3.930), (0.817, 1.275), (1.120, 1.180), (-1.700, 3.765), None),  # the knob unit beside the copier, moved in by 0.05 onto its desk
    ((0.0275, -0.6725), (1.336, 1.794), (1.680, 1.740), (-0.060, -0.798), 1.900),  # the cameras
)
# Two bars join the shelf of the second white keyboard with its desk: the shelf's middle and bearing; right and forward of it; half as thick; heights.
HANGERS = ((0.4188, 1.3844, 0.0), 261.9), ((-0.345, 0.345), -0.222), (0.008, 0.012), (0.8045, 0.9262)
POLE_R, POLE_SIDES, ARM_HALF, COLLAR_R, COLLAR_HIGH = 0.019, 8, 0.022, 0.027, 0.050  # and the collar round it under its arm (D)

# ================================================================ voice panels (D): middle of the picture, the bearing it faces, its lean back
VOICES = (
    ((2.932, -2.629, 0.887), (194.9, 19.3)),
    ((0.924, -3.859, 0.868), (239.9, 19.1)),
    ((-1.047, -3.776, 0.876), (239.9, 19.1)),
    ((-3.111, -2.305, 0.906), (291.7, 19.1)),
    ((-3.821, -0.233, 0.900), (322.7, 14.7)),
    ((-3.690, 0.931, 0.931), (330.6, 18.7)),
    ((-2.041, 3.488, 0.976), (357.2, 9.9)),
    ((3.511, -0.127, 0.904), (149.8, 10.0)),
    ((3.887, -0.492, 0.906), (146.7, 19.1)),
    ((0.565, -0.481, 1.301), (13.5, 1.0)),  # let down with the knob unit under it
    ((-0.549, -0.699, 1.292), (102.6, 15.3)),
    ((0.798, 0.722, 1.245), (282.1, 12.0)),
)
ON_A_UNIT = 7  # it stands on the third knob unit and needs no bar
VOICE_OUTER, VOICE_DEPTHS = (-0.1523, -0.1377, 0.1478, 0.1353), (-0.1036, 0.0)  # left, foot, right, head; back and front
VOICE_SIZE, VOICE_HOLE = (0.190, 0.146), (-0.0962, -0.0742, 0.0962, 0.0742)
VOICE_PLATE, VOICE_PLATE_OVER = (-0.1322, -0.1164, 0.1302, 0.1173), 0.0014  # the plate round the picture, and metres before the front
VOICE_LINE, VOICE_LINE_WIDE = (-0.1131, -0.0971, 0.1111, 0.0989), 0.0022  # a pale line on it: left, foot, right, head; there is none along its head
VOICE_SLOTS = (-0.0935, -0.0820, -0.0705, -0.0590), 9, (0.0070, 0.0205)  # on both sides and on top: forward, how many beside each other, size
VOICE_SLOTS_FROM = 0.017  # metres from each edge to the first

# ================================================================ knob units (D): middle of the plates' face, the bearing it looks to, its lean back
# Then whether it has a third plate, and what holds it. The third one from the front stands on the desk round the column, let down by 0.024.
KNOB_UNITS = (
    ((-1.7161, 3.6475, 1.1079), (48.4, 0.0), False, "arm"),
    ((0.7097, 0.6074, 1.4878), (288.7, 14.9), True, "bar"),
    ((0.5698, -0.5173, 1.0573), (14.8, 0.0), False, "bar"),
    ((3.4366, -0.1076, 0.6870), (153.7, 14.9), False, "block"),
    ((3.8274, -0.4251, 0.6874), (153.8, 17.2), True, "bar"),
    ((3.2105, -2.3557, 0.8131), (193.8, 0.0), True, "bar"),
    ((1.3099, -3.8530, 0.8236), (239.3, 0.0), True, "bar"),
    ((-1.4409, -3.7569, 0.8214), (239.3, 0.0), True, "bar"),
    ((-3.0993, -2.2614, 0.6413), (283.4, 14.9), True, "bar"),
    ((-3.7350, -0.0491, 0.6452), (334.0, 21.0), True, "bar"),
    ((-3.7239, 0.8264, 0.6765), (333.7, 14.9), False, "bar"),
)
KNOB_WIDE, KNOB_HIGH, KNOB_BACK = (0.2846, 0.4162), 0.1690, -0.1274  # with two plates and with three; its height; its back behind the plates
KNOB_EDGE = -0.0018  # the body's front lies so far behind them
KNOB_FIRST = {False: -0.1215, True: -0.1872}  # the left end of the first plate, with two of them and with three
# From one plate to the next; the width of each, its foot and its head; the dark joint round it.
KNOB_STEP, KNOB_PLATE, KNOB_JOINT = 0.1332, (0.1127, -0.0656, 0.0630), 0.0022
KNOBS = (  # on the first plate, from its left end: right, up, radius, and how far its pointer is turned from upright, clockwise
    (0.0320, -0.0400, 0.0128, -20.0),
    (0.0840, -0.0400, 0.0128, 25.0),
    (0.0304, 0.0110, 0.0135, -40.0),
    (0.0841, 0.0110, 0.0128, 0.0),
    (0.0304, 0.0430, 0.0100, 30.0),
    (0.0841, 0.0430, 0.0085, 110.0),
)
# And those of the third.
KNOBS_RIGHT = ((0.0336, 0.0110, 0.0135, 70.0), (0.0867, 0.0110, 0.0128, 35.0), (0.0336, 0.0430, 0.0085, 15.0), (0.0867, 0.0430, 0.0085, 65.0))
KNOB_RISES, KNOB_SIDES = 0.0165, 10
# Pale lines round two knobs each: left and right; foot and head; how wide.
KNOB_FRAMES = ((0.0121, 0.0503), (0.0676, 0.1023)), (-0.0153, 0.0594), 0.0011
KNOB_LAMPS = (0.0580, 0.0310, 0.0036), (0.0113, -0.0220, 0.0036)
# From the left end of the second plate: right, up and radius; the dark bars on it, and how wide one is.
PLATE_SPEAKER, SPEAKER_BARS = (0.0563, 0.0090, 0.0405), ((-0.024, -0.012, 0.0, 0.012, 0.024), 0.0030)
SPEAKER_JACKS = (0.0269, 0.0841), -0.0440, 0.0030
UNIT_SCREW_IN, UNIT_SCREW = 0.0070, 0.0034  # metres from the edges, and its radius

# ================================================================ jack boxes (D): middle of the front, the bearing it looks to, its lean back
# The first four stand upright on the ledge, let down onto it. The others lie across under a desk, and a block joins each with that.
JACKS = (
    ((-3.5923, -0.3583, 0.5144), (332.8, 11.9), True),
    ((-3.5923, 1.0657, 0.5144), (332.8, 11.9), True),
    ((-2.9141, -2.1705, 0.5325), (292.5, 21.5), True),
    ((3.5900, -0.5671, 0.5280), (145.7, 18.9), True),
    ((-1.3202, -3.4136, 0.5837), (236.6, 0.0), False),
    ((0.7903, -0.6007, 0.8378), (14.1, 0.0), False),
    ((1.3505, -3.5359, 0.5838), (216.1, 0.0), False),
    ((2.1395, -2.8715, 0.5835), (192.1, 0.0), False),
)
JACK_BODY = (-0.1056, -0.1444, -0.0802), (0.1056, 0.0, 0.0802)  # two corners, lying across
JACK_RED, JACK_RED_OVER = (-0.1056, 0.0220, 0.0793, 0.0659), 0.0050  # the red plate, along the upper edge; it stands out so far
JACK_CLAMPS, JACK_CLAMPS_OVER = ((-0.1056, 0.0220, -0.0850, 0.0659), (0.0640, 0.0220, 0.0793, 0.0659)), 0.0081  # what holds its two ends
JACK_TAG = (0.0793, 0.0262, 0.0983, 0.0620)  # white, at its right end
JACK_OVAL, JACK_SPOT = ((0.0200, 0.0430), (0.0280, 0.0125)), (-0.0562, 0.0430, 0.0085)  # middle, half as long and as high; a round one
JACK_HOLES, JACK_HOLE = ((0.0049, 0.0350), 0.0430), (0.0080, 0.0062)  # the two dark sockets in it: right, up; ring and hole
JACK_GROOVES = (-0.0250, -0.0760), (-0.1056, 0.0901), 0.0024  # dark lines: up; from where to where; how wide
JACK_SOCKETS, JACK_SOCKET = ((-0.0740, -0.0447, 0.0190, 0.0482), (0.0, -0.0485)), (0.0068, 0.0048)  # right and up of each; ring and hole
JACK_FRAMES = ((-0.0835, -0.0352), (0.0095, 0.0577)), 0.0107, 0.0011  # pale lines beside and under each two: left and right; half as high; wide
JACK_SCREWS, JACK_SCREW = (0.0990, 0.0740), 0.0030
JACK_BLOCK, JACK_UNDER = (0.090, -0.130, -0.020), 0.0018  # half as wide, back and front of the block over it; so far under the desk's face that ends

# ================================================================ keyboards (D): middle in the plan and foot, and the bearing each is read from
RADAR_LEFT = (((0.9203, -3.6860, 0.7362), 239.5),)  # with the ball on the left, then on the right
RADAR_RIGHT = (
    ((-1.4598, 3.3168, 0.8175), 43.0),
    ((-2.5134, -2.6044, 0.5309), 283.2),
    ((1.9639, -3.1616, 0.5311), 193.2),
    ((3.3099, -1.9326, 0.5337), 193.2),
)
KEY_SHEET = (512, 480)  # pixels of the picture of the radar keys, which the block of keys fills
KEYS_WITHOUT_TRAY = "#9B9C9E"  # the paint by which the tray of the shared keyboard is told: here none has one
SURFACE_KEYBOARDS = (
    ((-3.6004, -0.9988, 0.6056), 328.5),
    ((-2.4828, -2.5827, 0.6045), 283.5),
    ((1.8710, -3.0643, 0.6047), 193.5),
    ((3.2879, -1.9017, 0.6074), 193.5),
    ((-1.6869, -3.4692, 0.7363), 235.7),
    ((-1.0736, 3.4090, 0.8176), 40.7),
)
BALL_PADS = (  # each to the right of its keyboard
    ((-3.5760, -0.7421, 0.6056), 328.7),
    ((-2.6471, -2.3839, 0.6045), 283.7),
    ((1.6722, -3.2286, 0.6047), 193.7),
    ((3.0891, -2.0660, 0.6074), 193.7),
    ((-1.6385, -3.6227, 0.7363), 236.6),
    ((-0.8329, 3.4419, 0.8176), 41.6),
)
# A box holds what one takes up: left, near the wall, right, near the person.
SURFACE_BOX, SURFACE_HIGH = (-0.1458, -0.0840, 0.1458, 0.0840), (0.0230, 0.0252)  # its sides end at the first height, its top is the second
SURFACE_BLOCK, SURFACE_ROWS, SURFACE_KEYS = (  # left and right end of the keys; far and near edge of each row; how high they stand and slope in
    (-0.1406, 0.1424),
    ((-0.0549, -0.0346), (-0.0330, -0.0125), (-0.0115, 0.0078), (0.0088, 0.0282), (0.0297, 0.0476), (0.0480, 0.0675)),
    (0.0355, 0.0020),
)
PAD_BOX, PAD_HIGH = (-0.0923, -0.0608, 0.0923, 0.0608), 0.0283
PAD_KEYS = (-0.0632, -0.0480, -0.0328, -0.0170), (-0.0310, -0.0150, 0.0010, 0.0170, 0.0310), (0.0068, 0.0368)  # middles; half a key, its top
PAD_GREEN = ((3, 0), (3, 1), (3, 2), (2, 0), (1, 0), (0, 4), (1, 4), (2, 4))  # which of them are green, by column and row
PAD_FIELD, PAD_BALL = ((0.0062, -0.0336, 0.0880, 0.0546), 0.0310), ((0.0485, 0.0092), 0.0190, 0.0095)  # the ball's middle, radius and height
WHITE_KEYBOARDS = (((1.4932, 0.2806, 0.9300), 222.9), ((0.4009, 1.4220, 0.8054), 261.9))  # the second lies on the shelf under its desk

WHITE_BOX = (-0.2437, -0.0976, 0.0), (0.2437, 0.0960, 0.0337)  # what the shared one takes up, two corners
WHITE_BODY = "#D3D4D1", "#959694"  # the paint the shared one gives its body, and what stands for it here

# ================================================================ lamps (D, lowered with the ceiling): the middle of the body, and the way it looks
LAMPS = (
    (-3.78, -0.41, 3.19, -0.03, -0.02, -1.00),
    (-3.72, 1.40, 3.19, 0.21, 0.15, -0.97),
    (-3.72, 0.48, 3.19, 0.32, -0.05, -0.95),
    (-3.31, 2.36, 3.21, -0.04, 0.01, -1.00),
    (-3.19, -2.01, 3.18, 0.07, 0.25, -0.97),
    (-2.61, 2.91, 3.21, 0.18, -0.27, -0.95),
    (-2.60, -2.72, 3.18, 0.28, 0.17, -0.95),
    (-2.07, -3.44, 3.18, -0.01, -0.04, -1.00),
    (-1.93, 3.53, 3.21, 0.25, -0.06, -0.97),
    (-1.03, -3.73, 3.19, -0.15, 0.21, -0.97),
    (-0.74, 3.91, 3.18, -0.05, -0.32, -0.95),
    (-0.10, -3.73, 3.19, 0.05, 0.32, -0.95),
    (0.79, -3.79, 3.19, 0.02, -0.03, -1.00),
    (2.06, -3.21, 3.19, -0.25, 0.06, -0.97),
    (2.75, -2.59, 3.19, -0.18, 0.27, -0.95),
    (3.45, -2.04, 3.19, 0.04, -0.01, -1.00),
    (3.78, -1.27, 3.15, -0.22, -0.14, -0.97),
    (3.80, -0.35, 3.15, -0.32, 0.05, -0.95),
    (3.87, 0.54, 3.15, 0.03, 0.02, -1.00),
)
LENS_BEFORE, NECK_TOP = 0.049, 3.405  # metres the lens lies before that middle; the height at which every neck ends, in its track
# The author's file has no track over six of them. Two like his others: the middle in the plan, the way it runs, half its length and width, its foot.
TRACKS = ((-2.644, 2.946), (1.330, 1.185)), ((3.850, -0.351), (0.028, 1.781))
TRACK_HALF, TRACK_FOOT = (1.176, 0.0235), 3.394

# ================================================================ strip printers (D): the foot of the box's middle, and the bearing its chute runs to
PRINTERS = ((-3.1661, 2.0964, 0.7270), 347.0), ((0.8869, -0.1061, 0.9724), 290.6)
PRINTER_BOX, PRINTER_HIGH, PRINTER_JOINT = (-0.0930, -0.1120, 0.0930, 0.1150), 0.1986, (0.0845, 0.0875)
PRINTER_UNIT = ((-0.0750, 0.0), (0.0400, 0.0560)), (0.1140, 0.1390), (0.0140, 16.0)  # foot and head; where its foot is; how thick, how far it leans
PRINTER_WINDOW, PRINTER_KNOB = ((-0.0175, 0.0230), (0.0680, 0.0270)), ((0.0290, 0.0350), 0.0040, 0.0040)
PRINTER_SLOT = (-0.0450, 0.1210, 0.0750, 0.1240)
CHUTE, CHUTE_WALL, CHUTE_LONG = (-0.0627, -0.0066, 0.0950), 0.0330, 0.2280  # its left and right side and the height it starts at; its sides
HOLDER, HOLDER_STRIP = ((0.0242, -0.3589, 0.0), (0.0550, -0.1579, 0.2800)), (-0.2680, 0.0200, -0.2420, 0.1880)  # the stack of strips behind it
HOLDER_FOOT = (-0.0028, -0.3340, 0.0), (0.0764, -0.1110, 0.0060)
PRINTER_BLOCK = 0.075, 0.070, 0.38  # the first stands beside its desk: half the block under it, right and forward, and the ledge's height

# ================================================================ the copier (D): the foot of its middle, and the bearing its front looks to
COPIER = (-0.4958, 3.7865, 0.8175), 55.7
COPIER_SIDES, COPIER_BACK, COPIER_FRONT = (-0.2142, 0.2201), -0.2696, 0.2685
COPIER_BAY, COPIER_BAY_BACK = (-0.1417, 0.2810, 0.1432, 0.4112), -0.0585  # the opening for its paper: left, foot, right, head
COPIER_SLOPE = (0.2685, 0.4662), (0.1109, 0.5783)  # the panel over it, from its lower edge to its upper one: forward and up
COPIER_HEAD = (-0.2964, -0.2701, 0.4907), (0.2964, 0.1109, 0.6161)
COPIER_FEEDER = (-0.2705, -0.2590, 0.6161), (-0.0785, 0.1014, 0.7050)
COPIER_LEAF = ((-0.0790, 0.6385), (0.2435, 0.6971)), (-0.1971, 0.0585), 0.0110  # the sheet that lies on it: right and up of its ends; depth; thick
COPIER_BLOCK = (0.1535, -0.1145, 0.6155), (0.2900, 0.0189, 0.6431)  # a low block beside that
COPIER_DISPLAY, COPIER_BUTTONS = (-0.0681, 0.0874, 0.20, 0.67), (0.1302, 0.1842, 0.20, 0.68)  # on the slope: left, right; from and to, in parts of it
COPIER_DOOR, COPIER_SLIT = (-0.1400, 0.1133, 0.1267, 0.2276), (-0.0541, 0.4219, 0.0667, 0.4521)

# ================================================================ small devices (D)
CLOCKS = (  # the middle of the body, the bearing its front looks to, its lean back. The second stands on a knob unit; the third is let down onto one
    ((-2.0309, -3.6697, 0.9441), (303.8, 16.9)),
    ((1.2230, -3.8891, 0.9415), (243.5, 7.4)),
    ((3.7300, -0.3730, 0.8150), (137.1, 9.9)),
)
CLOCK_BODY = (-0.0771, -0.0755, -0.0238), (0.0771, 0.0755, 0.0238)
CLOCK_FACE, CLOCK_WINDOW = (-0.0757, -0.0224, 0.0757, 0.0224), (-0.0551, -0.0116, 0.0364, 0.0175)
CLOCK_DIGITS = (-0.0094, 0.0029), (0.0910, 0.0285)
CLOCK_KNOBS = (  # right, up, radius, how far it stands out
    (-0.0652, -0.0122, 0.0050, 0.0111),
    (0.0430, -0.0084, 0.0031, 0.0047),
    (0.0567, -0.0084, 0.0031, 0.0047),
    (0.0692, -0.0084, 0.0031, 0.0047),
)
CLOCK_BAR = 0.075  # metres from the third back to the voice panel behind it
SHEAR = (-2.200, -3.373, 0.916), (300.1, 14.8)  # the wind shear box: the middle of its screen
SHEAR_FRAME = (-0.1300, -0.1832, 0.1335, 0.0885), (-0.1165, -0.0710, 0.1165, 0.0710), (-0.1310, 0.0, -0.0030), 0.0030  # as framed takes a screen
SHEAR_SCREEN = (0.0, 0.0), (0.2300, 0.1390)
SHEAR_FLAP, SHEAR_BAR = (-0.0780, -0.1810, 0.0740, -0.0950), ((-0.0640, -0.001, -0.1206), (0.0553, 0.0100, -0.1100))
SHEAR_SPEAKER, SHEAR_BUTTON = (0.1030, -0.1415, 0.0250), ((-0.1230, -0.001, -0.1770), (-0.0870, 0.0060, -0.1550))
STAMPS = ((1.9674, -3.3201, 0.7340), 197.6), ((-0.5186, -3.6465, 0.7364), 235.7)  # the foot of each time stamp's middle, and its bearing
STAMP_HALF, STAMP_SIDE = 0.0714, (  # half its width; seen from its side: forward and up
    *((-0.0743, 0.0), (0.0752, 0.0), (0.0752, 0.0127), (0.0533, 0.0356), (0.0533, 0.0421), (0.0759, 0.0421), (0.0759, 0.0996)),
    *((0.0480, 0.1179), (0.0130, 0.1326), (-0.0119, 0.1371), (-0.0373, 0.1377), (-0.0622, 0.1325), (-0.0743, 0.1286)),
)
STAMP_COVER, STAMP_COVER_OVER = (0.0127, 0.0720), 0.0010  # the pale cover on its right part, over the last points of that outline from the sixth on
STAMP_WINDOW = (-0.0600, -0.0060), 7, (0.10, 0.90)  # right, on which edge of the outline, and from where to where on it
ORANGE = (0.6436, -0.1870, 1.3753), 14.4  # the small orange box on the column's base, let down onto it: the middle of its front
ORANGE_BODY, ORANGE_FACE = ((-0.0385, -0.0880, -0.0381), (0.0385, 0.0, 0.0381)), (-0.0295, -0.0295, 0.0295, 0.0295)
ORANGE_DISPLAY, ORANGE_KEYS = (-0.0235, 0.0010, 0.0235, 0.0200), ((-0.0150, -0.0040, 0.0070, 0.0180), -0.0125, 0.0035)

# ================================================================ clipboard, papers and what else lies on the desks (D)
CLIPBOARD, CLIPBOARD_SIZE, CLIPBOARD_THICK = ((-1.0640, -0.1672), 181.1), (0.2980, 0.2110, 0.0100), 0.0036  # long, broad, radius of corners
CLIP_BAR = (-0.1300, 0.0, -0.0585), (-0.1130, 0.0080, 0.0585)  # two corners of what presses on the paper: right, up, and across
CLIP_LEVER, CLIP_THICK = ((-0.1220, 0.0078, 0.0450), (-0.1400, 0.0160, 0.0250), (-0.1490, 0.0212, 0.0110)), 0.0015  # right, up, half across
PAPERS = (  # the author's picture; what is drawn for it, or None for a plain sheet; middle; wide and high; the bearing it is read from
    (20, "paper plan", (-3.700, -0.673), (0.359, 0.276), 327.8),
    (41, "paper plan", (-3.693, -1.106), (0.396, 0.244), 325.7),
    (21, "paper table", (-3.672, 1.254), (0.280, 0.216), 257.3),
    (168, "paper table", (-3.573, 1.478), (0.280, 0.216), 257.3),
    (169, "paper table", (-3.486, 1.695), (0.280, 0.216), 257.3),
    (170, "paper table", (-3.408, 1.918), (0.280, 0.216), 257.3),
    (20, "paper plan", (-2.362, -2.868), (0.359, 0.276), 283.1),
    (49, "paper table", (-0.260, -3.541), (0.148, 0.134), 328.9),
    (61, "paper table", (0.671, -3.593), (0.148, 0.134), 328.9),
    (20, "paper plan", (1.682, -3.501), (0.359, 0.276), 192.6),
    (9, "paper plan", (2.254, -2.983), (0.222, 0.190), 283.2),
    (40, "paper table", (2.415, -2.743), (0.130, 0.116), 282.1),
    (41, "paper plan", (2.746, -2.481), (0.396, 0.245), 194.9),
    (10, "paper plan", (3.198, -2.095), (0.374, 0.240), 193.3),
    (30, "paper plan", (3.502, -1.818), (0.373, 0.240), 193.3),
    (20, "paper plan", (3.687, -0.884), (0.359, 0.276), 146.8),
    (170, "paper table", (1.163, 0.417), (0.280, 0.216), 313.2),
    (36, "paper table", (1.256, 0.129), (0.279, 0.216), 223.5),
    (169, "paper table", (1.390, 0.477), (0.280, 0.216), 313.2),
    (168, "paper table", (1.620, 0.527), (0.280, 0.216), 313.2),
    (37, "paper table", (1.796, 0.249), (0.279, 0.216), 223.5),
    (21, "paper table", (1.860, 0.571), (0.280, 0.216), 313.2),
    (47, "paper table", (0.063, 1.439), (0.294, 0.226), 350.6),
    (47, None, (0.330, 1.330), (0.294, 0.226), 260.2),
    (47, "paper table", (0.430, 1.262), (0.279, 0.216), 260.2),
    (48, None, (0.655, 1.105), (0.240, 0.205), 261.8),
)
# Metres one lies over the desk, and each later one more; the height from which a desk is looked for.
PAPER_OVER, PAPER_OTHER, PAPER_FROM = 0.0010, 0.0004, 1.10
FIELDS = (2.0278, -3.1105), (0.179, 0.159), 195.3, ((-0.0760, -0.0700, -0.0040, 0.0700), (0.0040, -0.0700, 0.0760, 0.0700))  # a card with two of them
HOLDER_SIZE, HOLDER_IN = (0.2610, 0.0340, 0.0170), 0.0040  # long, deep and high; how far inside its edge the strip lies
HANDSET = (3.6355, 0.4565, 0.7320), 150.8  # a small pale device with keys on the desk on bearing 318
HANDSET_HALF, HANDSET_SIDE = 0.0430, ((-0.0870, 0.0), (0.0870, 0.0), (0.0870, 0.0300), (-0.0870, 0.0560))  # half its width; from its side
HANDSET_DISPLAY, HANDSET_KEYS = (-0.0300, 0.0300, 0.08, 0.26), ((-0.0240, 0.0, 0.0240), (0.36, 0.48, 0.60, 0.72), (0.0075, 0.035))

# ================================================================ what the cut holds of the room in the boxes of devices, and the other way round (D)
# The middle of the box of each piece. Desks, shelf, trays, brackets under the desks and two pulls belong to the room.
FURNITURE = {
    "white keyboards": ((1.5200, 0.3567, 0.9117), (0.4185, 1.3837, 0.8553)),
    "surface keyboards": ((-3.6631, -0.9034, 0.6712),),
    "small devices": ((0.7024, -0.3485, 0.9574),),
    "jack boxes": ((-3.7436, -0.4728, 0.5463),),
    "knob units": ((-2.9605, -2.3575, 0.5395),),
    "radar keyboards": ((-2.6136, -2.5538, 0.5425), (1.9143, -3.2630, 0.5426), (3.2589, -2.0325, 0.5453)),
    "strips": ((-1.7961, 3.0208, 0.7491), (-1.1298, 3.1802, 0.7505), (0.4120, -0.5341, 0.7797), (0.9296, -0.0145, 0.7782)),
}
# The third clock, the foot of the plan on bearing 028, the ring round the ball of the radar keyboard beside the copier, the unlit screen on bearing
# 166, and what is left of a mount behind the radar on 340.
NOT_ROOM = ((3.7020, -0.3690, 0.8680), (1.9170, -3.6825, 0.5565), (-1.2835, 3.3980, 0.8450), (-3.8275, 1.4300, 0.8370), (4.0165, -1.1180, 0.8280))
SAME_PIECE = 0.006  # metres
STAMP_ROOM = (-0.0735, -0.0785, 0.0005), (0.0735, 0.0785, 0.1400)  # the second time stamp is one piece with its desk: what lies wholly in here
PAPER_HOLES = (9, 20, 40, 47, 48)  # these papers fill a hole in their desk and get its paint; the author's others go
# The author's trays under the desks have walls of one side only: heights between which such a wall lies whole, and how far up it may look.
TRAY_WALLS, TRAY_UPRIGHT = (0.520, 0.645), 0.1

# ================================================================ pictures: where each lies in its sheet (brief)
PLACES = {  # left, top, wide, high in pixels
    "surface keys": (6, 6, 448, 258),
    "radar keys": (466, 6, *KEY_SHEET),
    "paper plan": (6, 276, 222, 148),
    "paper table": (240, 276, 96, 68),
    "voice": (6, 6, 330, 253),
    "clock": (348, 6, 158, 37),
    "wind shear": (348, 107, 158, 96),
    "printer": (348, 215, 158, 63),
}
SHEETS = Sheets(PLACES, on_screens=("voice", "clock", "wind shear", "printer"), pictures=1024, screens=512)
KEPT = 23  # the only picture of DN's that is kept, the surface keyboard
NOT_READ = (7, 43, 51, 88, 119)  # the screws' and the aerial photo's, which go unread, and the two that are never opened
READ = tuple(n for n in range(175) if n not in NOT_READ)  # those that cab_cut.py reads for the colour of their triangles
# The photo keeps its hues and loses what is over this chroma. What is lighter than the first of these L* is drawn together to under the second.
# Otherwise its lit keys would shine beside the paints of the room (C).
PHOTO_CHROMA, PHOTO_LIGHT = 34.0, (55.0, 78.0)

# ================================================================ what is on them (brief, "What the script draws"): parts from the left and the top
SCREEN_PICTURES = {  # pixels of each monitor's picture, across and down
    **dict.fromkeys(("radar", "surface", "info"), (1024, 1024)),
    **dict.fromkeys(("taxi", "cameras"), (1024, 512)),
    **dict.fromkeys(("runways", "taxiways", "flow", "weather", "wind", "list", "clearance", "desk"), (512, 512)),
}
PICTURE_OF = {"monitor_178_lights": "runways", "monitor_153_lights": "taxiways"}  # all others show the picture of their kind
TOWER_NAME, TOWER_NAME_BOX, TOWER_NAME_HIGH = "SAN FRANCISCO ATCT", (0.470, 0.092, 0.752, 0.180), 29  # where draw_info has it, and how high, pixels

# The airfield in metres east and north of the tower. Its runways are RUNWAY_ENDS. Along both sides of each pair runs a taxiway, so far from the
# middle line, and so many cross the pair (C). Terminals, from the ground plans of our models in the manifest: both ends of each block's middle line,
# and how wide it is. The bay north of the crossing, round the ends of 19 and 28 and along the south shore (C).
RUNWAY_PAIRS, TAXIWAY_OFF, TAXIWAYS_ACROSS = (("10L/28R", "10R/28L"), ("1L/19R", "1R/19L")), 130.0, np.linspace(0.05, 0.95, 6)
TERMINALS = (
    ((-860, 300), (-580, 130), 80),
    ((-515, 115), (-455, -160), 170),
    ((-430, -170), (-560, -510), 90),
    ((-330, -175), (-50, -55), 90),
    ((-60, -50), (75, -125), 70),
    ((-135, -160), (-240, -620), 105),
    ((-75, 190), (260, 150), 85),
    ((-15, 170), (5, 0), 85),
    ((215, 270), (250, 105), 105),
)
BAY = (
    *((400, 2300), (700, 1700), (1035, 1237), (1129, 1414), (1704, 1317), (1288, 533), (2544, -134), (2268, -688), (1026, -66)),
    *((850, -700), (800, -1200), (560, -2300), (3600, -2300), (3600, 2300)),
)
FIELD_TARGETS = ((1920, -29), (385, -743), (-340, 210), (-110, 330), (360, 40), (-370, -330), (120, -330), (640, 520))  # on runways and aprons

# How each map shows it: where the tower stands on it, how many metres it is across, and the bearing that is up.
SURFACE_FIELD, TAXI_FIELD, LIGHTS_FIELD = ((0.42, 0.55), 4600.0, 0.0), ((0.479, 0.685), 5100.0, 28.0), ((0.258, 0.574), 5100.0, 0.0)
PLAN_FIELD, RADAR_FIELD = ((0.363, 0.465), 5635.0, 0.0), ((0.36, 0.55), 40_000.0, 0.0)
SURFACE_PAINTS = "#2E3236", "#24405C", "#4A4F54", "#7A7E82", "#050606"  # ground, water, terminals, the runways' rim and the runways
SURFACE_RUNWAY, SURFACE_TARGET = (18.0, 14.0), 8  # pixels: rim and runway, a target
TAXI_PAINTS, TAXI_WIDE = ("#0C0D0E", "#3A3E42", "#6A6E70"), (6.0, 9.0)  # ground, taxiways and terminals, runways; how wide both lines are, pixels
TAXI_FIELDS, TAXI_COLUMN = ("#3C9A44", "#3C64A0", "#A89A30", "#A0522D"), (0.010, 0.030, 0.075, 0.150, 0.180)  # left, top, right, high, and the step
LIGHTS_ROOM = 0.06, 0.20, 0.76, 0.94  # what the runways fill of their picture
TAXIWAY_PAINTS, TAXIWAY_WIDE = ("#12303A", "#24505A", "#3C9A44", "#6F8A90"), (5.0, 3.0)  # ground, runways, taxiways, keys; runway and taxiway, pixels
TAXIWAY_KEYS = 0.80, 0.06, (0.082, 0.080), (0.095, 0.098)  # left and top of the first of two columns of eight, their size and their step

# The approach radar: its half ring, round on the screen, with the two places between which it runs over the top; its coast and its other lines.
RADAR_PAINTS, RADAR_LINE = ("#0A1420", "#5E9A8C", "#A0A09C"), 3.0  # ground, lines, targets
RADAR_ARC = (0.45, 0.45), 0.40, ((0.05, 0.63), (0.80, 0.42))  # its middle, its radius as a part of the picture's height, and its ends
RADAR_LINES = (
    ((0.24, 0.10), (0.17, 0.28), (0.24, 0.42), (0.34, 0.53), (0.52, 0.60), (0.70, 0.75)),
    ((0.62, 0.30), (0.88, 0.42), (0.96, 0.62), (0.86, 0.90), (0.55, 0.84), (0.35, 0.72), (0.62, 0.30)),
    ((0.72, 0.05), (0.98, 0.28)),
)
RADAR_COURSES, RADAR_DASH = (((0.05, 0.375), (0.95, 0.855)), ((0.05, 0.425), (0.95, 0.905))), (0.022, 0.012)  # a dash and a gap
RADAR_RINGS, RADAR_RING, RADAR_RUNWAY = ((0.23, 0.05), (0.95, 0.15), (0.07, 0.80), (0.90, 0.94)), 0.012, 2.0
RADAR_TARGETS = ((0.50, 0.33), (0.66, 0.47), (0.78, 0.66), (0.30, 0.61), (0.56, 0.72), (0.18, 0.55))

# The traffic map: coast, courses that meet with their dots, an empty field and two upright scales.
FLOW_GROUND, FLOW_COAST = "#1C2A36", ((0.18, 0.05), (0.10, 0.45), (0.32, 0.95))
FLOW_MEET, FLOW_FROM = (0.30, 0.50), ((0.03, 0.22), (0.14, 0.95), (0.62, 0.18), (0.63, 0.62))
FLOW_DOTS, FLOW_FIELD, FLOW_UPRIGHTS = (0.22, 0.50, 0.80), (0.69, 0.06, 0.98, 0.40), (0.76, 0.90)
FLOW_TICKS = ("#3C8A44", "#3C8A44", AMBER, "#3C8A44", "#8A2C24", AMBER)

# The weather map: squares of its net across and down, and where the patches lie: middle, and how far they reach, right and down (C).
WEATHER_NET, WEATHER_WAVES, WEATHER_ROUGH, WEATHER_SEED = (9, 6), (45.0, 200.0), 0.20, 750  # and how much its noise tears a patch
WEATHER_PATCHES, WEATHER_CORE = ((0.22, 0.10, 0.30, 0.18), (0.70, 0.04, 0.26, 0.15), (0.84, 0.78, 0.18, 0.24)), 0.42  # over the edge of a patch

# The wind display: its ring's middle and radius, a part of the height; what it says, where and how high; its rows of bars.
WIND_PAINTS, WIND_RING, WIND_FROM = ("#0C0F0E", "#8FA0A0", "#3C9A44"), ((0.70, 0.29), 0.215), 280.0
WIND_WORDS = (("280", (0.07, 0.12), 74), ("12", (0.07, 0.34), 74), ("30.02", (0.07, 0.58), 50))
WIND_ROWS = 0.07, 0.76, 0.93, 0.92

# Four cameras on an empty apron, from four sides: the horizon; left and right end of the terminal and how high it stands; the place to which the
# lines of the stands run, and how far they spread toward the camera (C).
APRONS = (
    (0.34, (0.0, 1.0, 0.15), (0.50, 2.7)),
    (0.30, (0.0, 0.44, 0.25), (0.22, 3.6)),
    (0.38, (0.55, 1.0, 0.28), (0.80, 3.2)),
    (0.20, (0.12, 0.86, 0.09), (0.55, 2.0)),
)
APRON_STANDS, CAMERA_JOINT = (0.10, 0.26, 0.42, 0.58, 0.74, 0.90), 2  # where the stands begin; pixels from the middle to each view

# The arrivals' list: where its five lines stand, how many bars along each, and the paints of line and bars.
LIST_LINES, LIST_BARS, LIST_PAINTS = (0.12, 0.31, 0.50, 0.69, 0.88), 14, ("#08090A", "#5A5E60", "#8A6A3A", "#4A6A8A")

# The wind shear's display: a runway in each line and what it says; pixels: how high, and where the two begin.
SHEAR_LINES, SHEAR_SAYS, SHEAR_HIGH, SHEAR_AT = ("19L", "19R", "10L", "10R"), "280 12", 14, (9, 66)

# Papers (C): their white is WHITE. The plan has no frame and wide edges, since each sheet shows as much of it as has the sheet's own shape.
PLAN_INK, PLAN_THICK, PLAN_BLOCKS = "#3A3C3E", 3.0, "#8A8D8F"
PLAN_BARS = tuple((0.58, top, right, top + 0.03) for top, right in ((0.76, 0.84), (0.82, 0.78), (0.88, 0.81)))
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
CARPET_PAINTS = "#1C2228", "#28303A", "#38424E"  # darkest, middle, lightest
# Granite is two sets of flecks, so that none runs into a worm: shortest and longest wave in pixels of 2 mm, and the share of each; and how much
# lighter and darker than its paint it gets, in sRGB: 5 L* up and down (C).
GRANITE_SIDE, GRANITE_SEED, GRANITE_FLECKS, GRANITE_DEPTH = 256, 750, (((2.0, 3.2), 0.75), ((3.2, 9.0), 0.55)), 0.05
STEEP = 0.5  # a face that looks up or down by less than this stands upright, and its granite is laid upright
CEILING_SIDE, CEILING_LINE, CEILING_LINE_PAINT = 256, 0.012, "#6A6E72"  # pixels; metres the grid between the tiles is wide

# ================================================================ triangles (brief): budget of each group, and what it is cut to
BUDGET = {
    "chairs": 30_000,
    "lamps": 2_300,
    "voice panels": 3_600,
    "knob units": 5_000,
    "jack boxes": 1_500,
    "radars": 1_200,
    "surface screens": 1_400,
    "information screens": 900,
    "wide screens": 700,
    "other screens": 1_000,
    "arms": 1_900,
    "radar keyboards": 5_300,
    "surface keyboards": 2_000,
    "white keyboards": 1_800,
    "red telephone": 2_200,
    "desk telephones": 4_000,
    "black handset": 500,
    "strip printers": 600,
    "coffee machine": 4_000,
    "microwave": 1_500,
    "portable radio": 640,
    "sink": 3_000,
    "copier": 1_200,
    "fire alarm": 250,
    "binoculars": 1_600,
    "clipboard": 200,
    "small devices": 1_400,
    "strips": 800,
    "screws": 0,  # they are part of the groups they sit on
    "louvres": 4_000,
    "room": 14_000,
    "shelf": 1_200,  # with ceiling, strip, two of the tracks and all that closes the room
    "monitors": 54,
}
RESERVE = {"room": 600}  # of 14,000: desks, trays and brackets that the brief counted with the devices on them
LIMITS = Limits(triangles=145_000, bytes=8_500_000, materials=34, images=18, pixels=1024, budget=BUDGET, reserve=RESERVE)
CUT_TO = {  # each one thing
    "chairs": 5_450,  # seat and back count with the number they had before they were rounded
    "red telephone": 2_200,
    "desk telephones": 2_000,
    "black handset": 500,
    "coffee machine": 4_000,
    "sink": 2_988,
}
# For the shading long edges are halved, metres: up to which height, how far out, and on faces from so many square metres on (C).
LONG_LOW, LONG_WALLS, LONG_FROM = 1.60, 4.35, 0.06
NEEDLE = 5e-5  # metres: a narrower triangle draws nothing, and Blender loses its normals on the way out (C)

# ================================================================ paint
# A face that nobody sees but whose edge ends in a visible one shows there in the app, as a row of dots. Where one looks from to find it: places in
# the plan by their X and Y, out to a radius, at these heights, then a ring round the cab, so high that no look goes in under the shelf, where our
# tower's wall is. What lies under a height is not asked: the stair (C).
LOOK_GRID, LOOK_REACH, LOOK_HEIGHTS = (-3.0, -1.5, 0.0, 1.5, 3.0), 3.4, (0.5, 1.07, 1.57, 2.27)
LOOK_RING, LOOK_RING_HEIGHTS, LOOK_OVER = 9.0, (2.0, 3.0), -0.05
LOOKED_AT = "room", "louvres", "copier"  # the groups that are asked
LOOK_STEP, LOOK_FINEST = 0.15, 6  # metres between the spots asked on a face, and how many along an edge at most
LOOK_CLEAR = 1e-5  # metres past the back of a face, from where one looks on
# His file stores most faces once for each side, in one plane, and a ray from behind may miss the front. So one asks twice: as things stand, and with
# each face moved so many metres the way it looks. That opens hair cracks along the edges, so only what one sees both times counts as seen.
LOOK_APART = 2e-5
# The walls between two boards side by side under one level top, up to so many metres high, count as seen only from the controller's place: from under
# the desk one glimpses them.
JOINT_WALL = 0.012
LEVEL = 0.999  # a face looks up from this height of its normal on
MATERIALS = {  # base colour and roughness (brief)
    "cab_plain": ("#FFFFFF", 0.80),
    "cab_metal": ("#FFFFFF", 0.45),
    "pictures": ("#FFFFFF", 0.60),
    "carpet": ("#FFFFFF", 0.95),
    "laminate": ("#FFFFFF", 0.60),
    "ceiling": ("#FFFFFF", 0.95),
    "screens": ("#14191C", 0.80),
}
WITH_PICTURES = (*TILES, "pictures")  # their colour is their picture's, so their vertex colour holds the shading alone
PAINTWORK = Paintwork(MATERIALS, ("#14191C", 0.80), tuple(MONITORS), WITH_PICTURES)
CONSOLE, PIER, SHELF_PAINT, CEILING_PAINT = "#393C40", "#333639", "#36393B", "#434547"
CARPET, GRANITE, STAIR_FLOOR_PAINT = "#28303A", "#5E6164", "#17191B"
BLACK, PANEL, HOUSING, CHAIR_PAINT, METAL, SINK = "#232426", "#4A4D50", "#54575A", "#3A3D40", "#9A9C9E", "#A4A7A8"
RED, CREAM, STAIR_EDGE, LENS, POT, SCREW = "#A5292B", "#AAA18F", "#A8903A", "#8F9498", "#2A3338", "#9EA3A6"
LEDGE_EDGE = "#7C7F82"  # the ledge's edge and the louvres' lower rims: as bare metal they glare in the sun (C)
# WHITE is the lightest paint of the room: papers, white keys and the machines would outshine the screens (review of San Jose's cab).
WHITE, DARK, SCREEN, DIAL, BOARD = "#A9AAA8", "#2A2C2E", "#14191C", "#17181A", "#8A6A44"
PICTURED = {1: ("laminate", GRANITE), 31: ("laminate", GRANITE), 53: ("carpet", CARPET), 60: ("carpet", CARPET)}  # by the number of his picture
# What cab_cut.py wrote for a picture is a paint of ours already.
OURS = ("#17191B", "#14191C", WHITE, "#232426", "#2A2C2E", "#9EA3A6", "#8A6A44")
# His greys by their lightness: up to which L*, and what stands for them. Black is lifted, so that edges read: in the room to one paint, elsewhere
# to another.
NEUTRAL, GREYS = 12, ((5.0, None), (20.0, BLACK), (27.0, PANEL), (48.0, HOUSING))  # counts of 255 by which the channels of a grey differ at most
# Where a pale grey is bare metal, and in which groups; in two more it is painted.
METAL_FROM, METAL_TO, METAL_GROUPS, PAINTED_GROUPS = 58.0, 88.0, ("chairs", "microwave", "tracks"), ("room", "louvres")
RED_OVER = 3.0  # a paint is red where its red channel is so many times the others
PAINT_OF = {  # a group and the paint his file stores
    ("chairs", "#383838"): CHAIR_PAINT,
    ("coffee machine", "#888888"): POT,
    ("lamps", "#F8D830"): LENS,
    ("room", "#F8D400"): STAIR_EDGE,
    ("tracks", "#383838"): BLACK,  # as the lamps on them
}
CREAMS = ("#F8FCE8", "#F8FCE4", "#E8E8D8", "#C8CCC0", "#CCCCC0")  # copier, printers and white keys
RADIO_PALE = 45.0  # L* over which a paint of the portable radio is one of its keys
# What any other of his paints is held to: the brief's chroma, no lighter than WHITE, and a colour darker still, since it draws the eye sooner (C).
CHROMA_MOST, LIGHT_LEAST, LIGHT_MOST, COLOUR_MOST = 40.0, 16.0, 69.0, 58.0
calm = lambda paint, chroma, light: held(textures.to_linear(textures.rgb(paint)), chroma, (LIGHT_LEAST, light))
GREEN, STRIP_GREEN = calm("#3C9A44", 26.0, 42.0), calm("#88E488", 26.0, 58.0)
STAMP_BLUE, ORANGE_PAINT = calm("#5BA8F0", 30.0, 50.0), calm("#C8622A", CHROMA_MOST, 52.0)
DEVICE_PAINTS = DevicePaints(
    console=CONSOLE, housing=HOUSING, white=WHITE, dark=DARK, black=BLACK, metal=METAL, screen=SCREEN, orange=ORANGE_PAINT
)
HOLDERS = (  # the strips' holders: middle, bearing, paint of the holder and of what lies in it
    ((-0.9569, -3.5241, 0.7362), 246.9, HOUSING, RED),
    ((-0.9698, -3.5895, 0.7362), 246.9, HOUSING, RED),
    ((-1.2286, -3.5895, 0.7362), 246.9, CREAM, SCREW),
)
FLAT_THINGS = ("strips", "clipboard", "radar keyboards", "surface keyboards", "white keyboards")  # they lie flat: the room is shaded without them
CHAIR = Chair(member=MASTER, middle=CHAIRS[MASTER][:2], faces=CHAIRS[MASTER][3], cushion=BLACK, post=CHAIR_PAINT, most=CUT_TO["chairs"])
# Beside the cut, never in the repo: the SHA-256 of each name of a person or maker that the gate looks for, in small letters, one a line.
NAMES = "cab-names.txt"


def lightness(colour):
    """The L* of a linear colour."""
    level = float(np.dot(colour, (0.2126, 0.7152, 0.0722)))
    return 116 * level ** (1 / 3) - 16 if level > 0.008856 else 903.3 * level


def grey_of(colour, group):
    """What stands for one of his greys, or None where no grey of the tables does."""
    light = lightness(colour)
    for most, paint in GREYS:
        if light <= most:
            return "cab_plain", paint or (CONSOLE if group in ("room", "tracks") else BLACK)
    if not METAL_FROM < light < METAL_TO:
        return None
    if group in PAINTED_GROUPS:
        return "cab_plain", LEDGE_EDGE
    return ("cab_metal", METAL) if group in METAL_GROUPS else None


def paint_of(picture, colour, alpha, group):
    """The material and the paint (hex) that stand for one of DN's. alpha is not asked: his file has nothing see-through."""
    stored = to_hex(textures.to_srgb(colour))
    counts = [int(stored[i : i + 2], 16) for i in (1, 3, 5)]
    if group == "sink":
        return "cab_metal", SINK
    if picture in PICTURED:
        return PICTURED[int(picture)]
    if group == "portable radio" and stored != BLACK:
        return "cab_plain", LENS if lightness(colour) > RADIO_PALE else CHAIR_PAINT
    if picture >= 0 and stored in OURS:
        return "cab_plain", stored
    if counts[0] > RED_OVER * max(counts[1:]):
        return "cab_plain", RED
    known = PAINT_OF.get((group, stored)) or (CREAM if stored in CREAMS else None)
    grey = grey_of(colour, group) if known is None and max(counts) - min(counts) <= NEUTRAL else None
    return grey or ("cab_plain", known or quiet(colour, max(counts) - min(counts)))


def quiet(colour, spread):
    """A paint of his in its own hue within our limits. spread is by how many counts of 255 its channels differ."""
    return held(colour, CHROMA_MOST, (LIGHT_LEAST, LIGHT_MOST if spread <= NEUTRAL else COLOUR_MOST))


# ================================================================ DN's room
def upright_places():
    """The place of each upright, at the foot of the middle of its face, and two corners of its box: right, forward and up."""
    for (x, y), bearing, wide, deep in UPRIGHTS.values():
        yield facing(FRAME, (x, y, 0.0), bearing), ((-wide / 2, -deep, 0.0), (wide / 2, 0.0, CEILING[1]))


def build_uprights():
    """The three uprights, plain boxes from the floor to the ceiling."""
    for place, box in upright_places():
        made = Parts()
        made.box(*box, plain(PIER), ends=(False, False))
        yield made.soup().placed(place)


def in_uprights(corners):
    """Which triangles lie wholly in one of the new uprights or on its faces."""
    more = np.array([UPRIGHT_ROOM] * 3)
    return np.any([inside(corners, place, (low - more, high + more)) for place, (low, high) in upright_places()], axis=0)


def build_base_back():
    """The dark upright face close behind the slats round the column's base."""
    (low, high, behind), ways = BASE_BACK, {side: ray(FRAME, side, 0) for side in BASE_GROOVES}
    lines = [(BASE_GROOVES[side] - behind) * way for side, way in ways.items()]
    corners = [lines[k] + lines[(k + 1) % 4] for k in range(4)]  # its sides stand square to each other
    for k, way in enumerate(ways.values()):
        spots = [corners[k - 1], corners[k]]
        yield flat([[x, y, z] for (x, y, _), z in zip([*spots, *spots[::-1]], (low, low, high, high), strict=True)], "cab_plain", DARK, way)


def build_room(cut):
    """What is no thing of its own: carpet, lining, desks, legs, counter, column, uprights, stair and parapets, and what closes the counter."""
    corners, looks = cut.part("room")
    kept = ~boxed(corners, *LOOSE_SHEET) & ~in_uprights(corners)
    corners, looks = corners[kept], looks[kept]
    looks = np.where(boxed(corners, *COLUMN) & (looks == plain(CONSOLE)), plain(PIER), looks)
    for scrap in SCRAPS:
        looks = np.where(boxed(corners, *scrap), f"laminate {GRANITE}", looks)
    level = np.char.startswith(looks, "carpet") & (np.ptp(corners[..., 2], axis=1) < 0.002)
    wide = ~level & (area(corners) > LONG_FROM) & (looks != plain(LEDGE_EDGE))
    split, split_looks = halved(corners[wide], looks[wide], LONG_LOW, LONG_WALLS)
    rest = ~level & ~wide
    made = [finish(np.concatenate([split, corners[rest]]), np.concatenate([split_looks, looks[rest]])), *build_uprights()]
    heights = corners[level][:, 0, 2].round(2)
    made += [build_carpet(corners[level][heights == z], CARPET) for z in np.unique(heights)]
    made += [tray_walls(corners, looks), *build_base_back()]
    case = Parts()
    case.loft([[(*spot, z) for spot in SINK_HOLE] for z in (SINK_CASE, SINK_PLATES)], plain(CONSOLE), (False, False))
    return join([*made, case.soup(), *plates_round(SINK_HOLE, SINK_PLATES, SINK_UNDER, SINK_BEYOND, ("laminate", GRANITE))])


def tray_walls(corners, looks):
    """The other side of every wall of the trays under the desks: one looks into them from above."""
    heights, (low, high) = corners[..., 2], TRAY_WALLS
    up = normalised(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]))[:, 2]
    walls = (heights.min(1) > low) & (heights.max(1) < high) & (np.abs(up) < TRAY_UPRIGHT) & (looks == plain(CONSOLE))
    return finish(corners[walls][:, ::-1], looks[walls])


def pull(corners):
    """The bar that stands for one pull of a louvred panel, as wide and high as the author's, from its front back into the board."""
    points = corners.reshape(-1, 3)
    side = ROOM_SIDES[half_widths(HIS_ROOM, points.mean(0)[None])[0].argmax()]
    turned = facing(FRAME, (0, 0, 0), side)
    own = turned.own(points)
    low, high = own.min(0), own.max(0) + [0, PULL_BACK, 0]
    (x, y, z), (wide, deep, up) = (low + high) / 2, (high - low) / 2
    turns, made = 2 * np.pi * (np.arange(PULL_SIDES) + 0.5) / PULL_SIDES, Parts()
    made.loft([[(x + end, y + deep * math.cos(t), z + up * math.sin(t)) for t in turns] for end in (-wide, wide)], f"cab_metal {METAL}")
    return made.soup().placed(turned)


def build_louvres(cut):
    """The louvred panels under the desks: the author's slats, and a plain bar for each of their pulls."""
    corners, looks = cut.part("louvres")
    pulls = (looks == plain(LEDGE_EDGE)) & (corners[..., 2].min(1) > PULL_OVER)
    waiting, made = corners[pulls], [finish(corners[~pulls], looks[~pulls])]
    while len(waiting):
        near = np.linalg.norm(waiting.mean(1) - waiting[0].mean(0), axis=1) < PULL_NEAR
        made.append(pull(waiting[near]))
        waiting = waiting[~near]
    if len(made) != PULLS + 1:
        raise ValueError(f"{len(made) - 1} pulls found on the louvred panels, and there are {PULLS}")
    return join(made)


# ================================================================ what closes the room
def build_lining_back():
    """The upright face close behind his lining, all round and down to the stair's floor, its cap under the shelf, the strip under the ledge, and
    that floor."""
    first = LINING[ROOM_SIDES[0]]
    ring = lambda a, z: np.array([on_ring(LINING_FRAME, b, a, z) for b in corner_bearings(LINING_FRAME, a)])
    foot, head, out = ring(first, STAIR_FLOOR), ring(first, LINING_TOP), ring(first + LINING_CAP, LINING_TOP)
    back, near = ring(first, LEDGE_UNDER), ring(first - LEDGE_WIDE, LEDGE_UNDER)
    made = [flat(foot, "cab_plain", STAIR_FLOOR_PAINT, (0, 0, 1))]
    for k, side in enumerate(ROOM_SIDES):  # a corner lies between its side and the next
        made.append(flat([foot[k - 1], foot[k], head[k], head[k - 1]], "cab_plain", CONSOLE, -ray(FRAME, side, 0)))
        made.append(flat([head[k - 1], head[k], out[k], out[k - 1]], "cab_plain", CONSOLE, (0, 0, 1)))
        if side in LEDGE_SIDES:
            made.append(flat([near[k - 1], near[k], back[k], back[k - 1]], "cab_plain", CONSOLE, (0, 0, 1)))
    return join(made)


def build_shelf(left_out):
    """The shelf between his room and our glass, the ceiling with its strip, and the back of the lining. left_out is a side of the shelf or None."""
    lid = ceiling_and_strip(FRAME, (CEILING[0], *CEILING), (STRIP_FOOT[0], *STRIP_FOOT), CEILING_PAINT)
    return join([shelf_between((HIS_ROOM, FRAME), SHELF, SHELF_BEVEL, SHELF_PAINT, left_out), *lid, build_lining_back()])


# ================================================================ the chairs
def shell_corners(corners, looks):
    """Which faces of the master are the lower corners of its back's shell: they lie so low that build_chairs would take them for the seat."""
    behind = (corners - [*CHAIR.middle, 0]) @ -ray(FRAME, CHAIR.faces, 0)
    low = (corners[..., 2].max(1) < SEAT_TOP) & (behind.min(1) > SHELL_BEHIND)
    return low & np.char.startswith(looks, plain(CHAIR_PAINT))


class WithoutCorners:
    """The cut as build_chairs reads it, without the shell's lower corners: rounded with the seat they would come apart from the shell."""

    def __init__(self, cut):
        self.cut = cut

    def part(self, name, member, whole):
        corners, looks = self.cut.part(name, member, whole=whole)
        kept = ~shell_corners(corners, looks) if whole else np.ones(len(corners), bool)
        return corners[kept], looks[kept]


def build_all_chairs(cut):
    """The chairs, all copies of one, the collars at the feet of their posts, and the lower corners of their backs."""
    places = [(x, y, CHAIR.faces - faces, floor) for x, y, floor, faces in CHAIRS]
    corners, looks = cut.part("chairs", MASTER, whole=True)
    low = shell_corners(corners, looks)
    low = finish(corners[low], looks[low])
    backs = [low.turned(turned, CHAIR.middle, (x, y, floor)) for x, y, turned, floor in places]
    master = replace(CHAIR, most=CHAIR.most - len(low))  # or the rest of the chair would be cut to so many more
    return join([build_chairs(FRAME, WithoutCorners(cut), master, places), chair_collars(places, CHAIR_PAINT), *backs])


# ================================================================ kitchen and small things
def disc(made, spot, before, sides, paint):
    """A flat round spot on a face. spot is right and up of its middle, and its radius."""
    x, z, radius = spot
    turns = 2 * np.pi * (np.arange(sides) + 0.5) / sides
    made.face([(x + radius * math.cos(t), before, z + radius * math.sin(t)) for t in turns], plain(paint), (0, 1, 0))


def build_sink(cut):
    """The author's sink, its lip lifted off the counter, with a sheet under its bowl."""
    corners, looks = cut.part("sink")
    sink, hole = finish(corners + [0, 0, SINK_LIFT], looks, CUT_TO["sink"]), np.array(SINK_HOLE)
    middle, z = hole.mean(0), sink.corners[..., 2].min() - SINK_SHEET_UNDER
    return join([sink, flat([(*p, z) for p in middle + SINK_SHEET * (hole - middle)], "cab_metal", SINK, (0, 0, 1))])


def build_radio(cut):
    """The author's portable radio in plain paints, with a flat disc in place of the cone of each speaker."""
    corners, looks = cut.part("portable radio")
    (radius, before), place, made = SPEAKER, facing(FRAME, (0, 0, 0), RADIO_FACES), Parts()
    forward = place.own(corners)[..., 1]
    cone = forward.max(1) > before + 0.002
    corners, looks, forward = corners[~cone], looks[~cone], forward[~cone]
    front = (np.abs(forward - RADIO_FRONT) < 0.001).all(1) & (looks != plain(BLACK))
    for x, z in SPEAKERS:
        disc(made, (x, z, radius), before, SPEAKER_SIDES, BLACK)
    return join([finish(corners, np.where(front, plain(HOUSING), looks)), made.soup().placed(place)])


def build_alarm():
    made = Parts()
    made.box(*ALARM_BODY, plain(RED))
    for low, high, paint in ALARM_PARTS:
        made.box(low, high, plain(paint))
    disc(made, ALARM_DISC, ALARM_BODY[1][1] + 0.0008, 8, WHITE)
    return made.soup().placed(facing(FRAME, *ALARM))


# ================================================================ what the cut holds in the wrong group
def middles(corners):
    """The number of the piece each triangle belongs to, and the middle of the box of each piece."""
    _, ids = np.unique(np.round(corners.reshape(-1, 3) / GRAIN).astype(np.int64), axis=0, return_inverse=True)
    part = np.unique(shared_parts(ids.reshape(-1, 3)), return_inverse=True)[1]
    low, high = np.full((part.max() + 1, 3), np.inf), np.full((part.max() + 1, 3), -np.inf)
    np.minimum.at(low, part, corners.min(1))
    np.maximum.at(high, part, corners.max(1))
    return part, (low + high) / 2


def of_pieces(corners, spots):
    """Which triangles belong to pieces whose boxes have their middles at some spots."""
    part, middle = middles(corners)
    off = np.linalg.norm(middle[:, None] - np.array(spots)[None], axis=2)
    for spot, nearest in zip(spots, off.min(0), strict=True):
        if nearest > SAME_PIECE:
            raise ValueError(f"no piece at {spot}, the nearest is {nearest:.3f} m off: look at FURNITURE and NOT_ROOM")
    return (off.min(1) < SAME_PIECE)[part]


def sort_room(cut):
    """Gives the room the desks and trays that the boxes of devices took from it, and takes out of it what is built anew."""
    group, corners, picture = (cut.data[name] for name in ("group", "corners", "picture"))
    room = cut.names.index("room")
    for name, spots in FURNITURE.items():
        mine = np.flatnonzero(group == cut.names.index(name))
        group[mine[of_pieces(corners[mine], spots)]] = room
    mine = np.flatnonzero(group == room)
    paper = np.isin(picture[mine], [row[0] for row in PAPERS])
    hole = np.isin(picture[mine], PAPER_HOLES)
    gone = of_pieces(corners[mine], NOT_ROOM) | inside(corners[mine], facing(FRAME, *STAMPS[1]), STAMP_ROOM) | (paper & ~hole)
    picture[mine[hole]] = 1  # his granite
    group[mine[gone]] = -1


# ================================================================ what holds the devices
class Round:
    """What stands round the devices, lining, ledge, desks and column, asked by rays."""

    def __init__(self, corners):
        self.tree = tree_of(corners)

    def far(self, start, way):
        """How far it is from a place to what is met first."""
        met, _, _, gap = self.tree.ray_cast(start, way, REACH)
        if met is None:
            raise ValueError(f"nothing within {REACH} m of {np.round(start, 2).tolist()} along {np.round(way, 2).tolist()}")
        return gap

    def least_over(self, places):
        """How far the lowest face over any of these places is from it. A place with nothing over it does not count."""
        gaps = [gap for met, _, _, gap in (self.tree.ray_cast(place, (0, 0, 1), REACH) for place in places) if met is not None]
        if not gaps:
            raise ValueError(f"nothing within {REACH} m over {np.round(places, 2).tolist()}")
        return min(gaps)

    def highest(self, place, size):
        """The height of the highest desk under a thing that takes up so much of it, right and forward."""
        spots = [place.world((i * size[0] / 2, 0.0, j * size[1] / 2)) for i in (-0.96, 0, 0.96) for j in (-0.96, 0, 0.96)]
        met = [self.tree.ray_cast((x, y, PAPER_FROM), (0, 0, -1), PAPER_FROM / 2)[0] for x, y, _ in spots]
        found = [point[2] for point in met if point is not None]
        if not found:
            raise ValueError(f"no desk under {np.round(place.point, 2).tolist()}")
        return max(found)


def bearing_of(place):
    """The bearing a thing looks to."""
    out = place.ways[1]
    return AXIS - math.degrees(math.atan2(out[1], out[0]))


def bar_behind(place, bar, round_, paint, *, plate=None):
    """The level bar from inside a device back to what stands behind it. plate is half the size of one it ends on there, and how thick."""
    start, (wide, high) = bar
    begin, made = place.world((0.0, *start)), Parts()
    back = facing(FRAME, begin, bearing_of(place) + 180)
    far = round_.far(begin, back.ways[1])
    made.box((-wide, 0.0, -high), (wide, far + BAR_INTO, high), plain(paint))
    if plate:
        across, up, thick = plate
        made.box((-across, far - thick, -up), (across, far + BAR_INTO, up), plain(paint))
    return made.soup().placed(back)


def stand_under(place, stand, round_, paint):
    """The neck and the plate that hold a thing in its place, upright whichever way it leans."""
    x, y, top = place.world((0.0, *stand.into))
    foot, (wide, deep), (across, along_it, ahead) = facing(FRAME, (x, y, 0.0), bearing_of(place)), stand.neck, stand.plate
    low, made, look = top - round_.far((x, y, top), (0, 0, -1)), Parts(), plain(paint)
    made.box((-wide, -deep, low), (wide, deep, top), look, ends=(False, True))
    if -stand.into[0] > ARM_FROM:
        made.box((-wide, 0.0, top - ARM_HIGH), (wide, -stand.into[0] - ARM_ENDS, top - PLATE_LESS), look)
    ring = lambda less, z: [(i * (across - less), ahead + j * (along_it - less), low + z) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    made.loft([ring(0.0, 0.0), ring(0.0, PLATE_HIGH / 2), ring(PLATE_LESS, PLATE_HIGH)], look, (False, True))
    return made.soup().placed(foot)


def upright(made, middle, rings, sides, look, *, ends=(False, True)):
    """A round shape about an upright axle: rings hold height and radius, from below or from above."""
    x, y = middle
    turns = 2 * np.pi * (np.arange(sides) + 0.5) / sides
    made.loft([[(x + r * math.cos(t), y + r * math.sin(t), z) for t in turns] for z, r in rings], look, ends)


def build_arms():
    """The poles with their collars and arms, each arm with its neck."""
    for foot, (low, high), (under, top), end, neck in POLES:
        made, way = Parts(), np.array(end) - foot
        long, half = float(np.linalg.norm(way)), ARM_HALF
        at = facing(FRAME, (*foot, 0.0), AXIS - math.degrees(math.atan2(way[1], way[0])))
        upright(made, (0.0, 0.0), ((low, POLE_R), (high, POLE_R)), POLE_SIDES, plain(BLACK))
        upright(made, (0.0, 0.0), ((under - COLLAR_HIGH, COLLAR_R), (top, COLLAR_R)), POLE_SIDES, plain(BLACK), ends=(True, True))
        made.box((-half, 0.0, under), (half, long + half, top), plain(BLACK))
        if neck:
            made.box((-half, long - half, top - 0.001), (half, long + half, neck), plain(BLACK))
        yield made.soup().placed(at)
    place, (across, ahead), (wide, deep), (low, high) = HANGERS
    made = Parts()
    for x in across:
        made.box((x - wide, ahead - deep, low), (x + wide, ahead + deep, high), plain(BLACK), ends=(False, False))
    yield made.soup().placed(facing(FRAME, *place))


# ================================================================ shapes on the face of a device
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


def lines_round(made, box, wide, before, paint):
    """Three thin lines along the left, the foot and the right of a rectangle."""
    x0, z0, x1, z1 = box
    for part in ((x0, z0, x0 + wide, z1), (x0 + wide, z0, x1 - wide, z0 + wide), (x1 - wide, z0, x1, z1)):
        sheet_of(made, part, before, paint)


def knob(made, spot, size, sides, paint):
    """A round knob before a face. spot is right, forward and up of its foot, size its radius and how far it stands out."""
    radius, out = size
    made.lathe(spot, ((-0.001, radius), (out, 0.88 * radius)), sides, plain(paint))


def plate_on(made, box, start, shape, look):
    """A plate that stands out from a face, closed in front. shape is how far its front lies before the face, and the bevel of its edge, or 0."""
    (x0, z0, x1, z1), (front, bevel) = box, shape
    ring = lambda y, less: [(x0 + less, y, z0 + less), (x1 - less, y, z0 + less), (x1 - less, y, z1 - less), (x0 + less, y, z1 - less)]
    rings = [ring(start, 0.0), ring(front - bevel, 0.0), ring(front, bevel)] if bevel else [ring(start, 0.0), ring(front, 0.0)]
    made.loft(rings, look, (False, True))


def screen_in(place, kind, spot, size):
    """A small screen before the face of a thing: its picture, right and up of the thing's middle, wide and high."""
    looks = bearing_of(place), math.degrees(math.asin(np.clip(place.ways[1][2], -1, 1)))
    return small_screen(FRAME, (kind, place.world((spot[0], 0.0, spot[1])), size, looks), (), SHEETS, WHITE)


def level_ring(box, less, z):
    """The corners of a rectangle of the plan at a height; box holds its left, back, right and front."""
    left, back, right, front = box
    return [(left + less, back + less, z), (right - less, back + less, z), (right - less, front - less, z), (left + less, front - less, z)]


def picture_from_above(name, box):
    """The place in its sheet of a point of a thing whose picture is laid on it from above, its upper edge away from the reader."""
    place, (left, back, right, front) = picture_place(SHEETS, name), box
    return lambda p: place((p[0] - left) / (right - left), (front - p[1]) / (front - back))


# ================================================================ the screens
def kind_of(name):
    return name.split("_", 2)[-1] if name in MONITORS else name.removeprefix("unlit_")


def of_screen(table, name):
    """What a table says of a screen: by its name, or else by its kind."""
    return table[name] if name in table else table[kind_of(name)]


def flat_housing(name):
    """The housing of a flat screen in its own axes: a frame round the picture, and behind it a flat back with a shallow box that has slits."""
    kind, (wide, high) = of_screen(SHAPE_OF, name), SCREENS[name][1]
    shape = HOUSINGS[kind]
    outer, (back, front), hump = shape.outer, shape.depths, shape.hump
    x, z = wide / 2 + GAP, high / 2 + GAP
    made = Parts(PANEL if name in PALER else BLACK)
    framed(made, (outer, (-x, -z, x, z), (back, front, 0.0), BEZEL), SCREEN if name in MONITORS else STAIR_FLOOR_PAINT)
    border(made, outer, hump, back, made.paint, way=-1)
    left, foot, right, head = hump
    corners = ((left, foot, 1, 1), (right, foot, -1, 1), (right, head, -1, -1), (left, head, 1, -1))
    ring = lambda y, less: [(x + a * less, y, z + b * less) for x, z, a, b in corners]
    made.loft([ring(back, 0.0), ring(shape.hump_back + 0.004, 0.0), ring(shape.hump_back, 0.004)], plain(made.paint), (False, True))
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
    sheet_of(made, box, front + OVER, DIAL)
    for x in across:
        middle = (box[1] + box[3]) / 2
        plate_on(made, (x - half, middle - half, x + half, middle + half), front, (front + 0.0022, 0.0), plain(HOUSING))


def info_front(made, front):
    """The nine plain keys under the picture of an information screen."""
    up, across, (wide, high) = INFO_KEYS
    for x in across:
        plate_on(made, (x - wide, up - high, x + wide, up + high), front, (front + 0.0025, 0.0), plain(HOUSING))


FACE_PARTS = {"radar": radar_front, "info": info_front}


def build_screens(round_):
    """The housings of the monitors and of the unlit screens with what holds each, by their groups."""
    made = {}
    for name in SCREENS:
        place, paint = monitor_place(FRAME, SCREENS, name), PANEL if name in PALER else BLACK
        mine = made.setdefault(of_screen(GROUP_OF, name), [])
        mine.append(flat_housing(name).placed(place))
        if name in STANDS:
            mine.append(stand_under(place, STANDS[name], round_, paint))
        elif name in SLIM_ONES:
            mine.append(bar_behind(place, SLIM_BAR, round_, paint, plate=WALL_PLATE))
        elif name not in ON_ARMS:
            mine.append(bar_behind(place, HIGH_BAR if name in HIGH_ONES else SCREEN_BAR, round_, paint))
    return {name: join(soups) for name, soups in made.items()}


# ================================================================ voice panels, knob units and jack boxes
def voice_box():
    """The housing of a voice panel: closed behind, a plate round the picture with a pale line on it, and rows of slots on both sides and on top."""
    made, (x0, z0, x1, z1), (back, front) = Parts(HOUSING), VOICE_OUTER, VOICE_DEPTHS
    ring = lambda y, less: [(x0 + less, y, z0 + less), (x1 - less, y, z0 + less), (x1 - less, y, z1 - less), (x0 + less, y, z1 - less)]
    made.loft([ring(back, 0.0), ring(front - BEZEL, 0.0), ring(front, BEZEL)], plain(PANEL), (True, False))
    border(made, (x0 + BEZEL, z0 + BEZEL, x1 - BEZEL, z1 - BEZEL), VOICE_PLATE, front, HOUSING)
    framed(made, (VOICE_PLATE, VOICE_HOLE, (front, front + VOICE_PLATE_OVER, 0.0), VOICE_PLATE_OVER / 2), SCREEN)
    lines_round(made, VOICE_LINE, VOICE_LINE_WIDE, front + VOICE_PLATE_OVER + OVER, SCREW)
    forward, count, (deep, long) = VOICE_SLOTS
    less = VOICE_SLOTS_FROM + long / 2
    for y in forward:
        for z in np.linspace(z0 + less, z1 - less, count):
            for x, way in ((x0 - OVER, -1), (x1 + OVER, 1)):
                made.face([(x, y + a * deep / 2, z + b * long / 2) for a, b in SQUARE], plain(DIAL), (way, 0, 0))
        for x in np.linspace(x0 + less, x1 - less, count):
            made.face([(x + b * long / 2, y + a * deep / 2, z1 + OVER) for a, b in SQUARE], plain(DIAL), (0, 0, 1))
    return made.soup()


def voice_places():
    return [facing(FRAME, middle, *looks) for middle, looks in VOICES]


def build_voice_panels(round_):
    one = voice_box()
    for k, place in enumerate(voice_places()):
        yield one.placed(place)
        yield screen_in(place, "voice", (0.0, 0.0), VOICE_SIZE)
        if k != ON_A_UNIT:
            yield bar_behind(place, VOICE_BAR, round_, PANEL)


def plate_of_knobs(made, left, knobs):
    """The knobs of a plate that begins at left, each with its pointer, and the pale lines round every two."""
    for x, z, radius, turned in knobs:
        knob(made, (left + x, 0.0, z), (radius, KNOB_RISES), KNOB_SIDES, BLACK)
        way = np.array([math.sin(math.radians(turned)), math.cos(math.radians(turned))])
        side = 0.0011 * np.array([way[1], -way[0]])
        ends = (0.1 * radius * way - side, 0.1 * radius * way + side, 0.8 * radius * way + side, 0.8 * radius * way - side)
        made.face([(left + x + a, KNOB_RISES + 0.0005, z + b) for a, b in ends], plain(WHITE), (0, 1, 0))
    pairs, (foot, head), wide = KNOB_FRAMES
    for x0, x1 in pairs:
        border(made, (left + x0, foot, left + x1, head), (left + x0 + wide, foot + wide, left + x1 - wide, head - wide), OVER, WHITE)


def speaker_plate(made, left):
    """The round loudspeaker in the middle of a plate that begins at left, with its bars and two small jacks."""
    (x, z, radius), (bars, wide), (jacks, up, half) = PLATE_SPEAKER, SPEAKER_BARS, SPEAKER_JACKS
    disc(made, (left + x, z, radius), OVER, SPEAKER_SIDES, BLACK)
    for off in bars:
        long = math.sqrt((0.94 * radius) ** 2 - (abs(off) + wide / 2) ** 2)
        sheet_of(made, (left + x + off - wide / 2, z - long, left + x + off + wide / 2, z + long), 2 * OVER, DIAL)
    for at in jacks:
        sheet_of(made, (left + at - half, up - half, left + at + half, up + half), OVER, DIAL)


def knob_unit(third):
    """A knob unit: a dark body with a plate of six knobs, one with a loudspeaker, and a third with four knobs where it has that."""
    made, half, high = Parts(), KNOB_WIDE[third] / 2, KNOB_HIGH / 2
    made.box((-half, KNOB_BACK, -high), (half, KNOB_EDGE, high), plain(BLACK))
    wide, foot, head = KNOB_PLATE
    lefts, more = [KNOB_FIRST[third] + k * KNOB_STEP for k in range(2 + third)], KNOB_JOINT
    for left in lefts:
        sheet_of(made, (left - more, foot - more, left + wide + more, head + more), KNOB_EDGE + OVER, DIAL)
        sheet_of(made, (left, foot, left + wide, head), 0.0, HOUSING)
    plate_of_knobs(made, lefts[0], KNOBS)
    speaker_plate(made, lefts[1])
    if third:
        plate_of_knobs(made, lefts[2], KNOBS_RIGHT)
    for x, z, radius in KNOB_LAMPS:
        disc(made, (lefts[0] + x, z, radius), OVER, 8, WHITE)
    edge, up = half - UNIT_SCREW_IN, high - UNIT_SCREW_IN
    for x in (-edge, 0.0, edge) if third else (-edge, edge):
        for z in (-up, up):
            disc(made, (x, z, UNIT_SCREW), KNOB_EDGE + OVER, 8, SCREW)
    return made.soup()


def build_knob_units(round_):
    units = [knob_unit(False), knob_unit(True)]
    for middle, looks, third, held_by in KNOB_UNITS:
        place = facing(FRAME, middle, *looks)
        yield units[third].placed(place)
        if held_by == "bar":
            yield bar_behind(place, KNOB_BAR, round_, BLACK)
        elif held_by == "block":
            yield stand_under(place, STANDS["knob unit"], round_, BLACK)


def ring_and_hole(made, spot, radii, before, sides):
    """A pale ring with a dark hole in it, on a face."""
    disc(made, (*spot, radii[0]), before, sides, SCREW)
    disc(made, (*spot, radii[1]), before + OVER, sides, DIAL)


def jack_box():
    """A jack box as it lies across: a grey box with a red plate that holds two sockets, and two rows of four more."""
    made, over = Parts(), JACK_RED_OVER
    made.box(*JACK_BODY, plain(HOUSING))
    plate_on(made, JACK_RED, -0.001, (over, 0.0), plain(RED))
    for box in JACK_CLAMPS:
        plate_on(made, box, over - 0.001, (JACK_CLAMPS_OVER, 0.0), plain(RED))
    sheet_of(made, JACK_TAG, OVER, WHITE)
    (x, z), (long, high) = JACK_OVAL
    made.face([(x + a * long, over + OVER, z + b * high) for a, b in OVAL], plain(HOUSING), (0, 1, 0))
    disc(made, JACK_SPOT, over + OVER, 6, HOUSING)
    across, up = JACK_HOLES
    for x in across:
        ring_and_hole(made, (x, up), JACK_HOLE, over + 2 * OVER, 6)
    levels, (left, right), wide = JACK_GROOVES
    for z in levels:
        sheet_of(made, (left, z - wide / 2, right, z + wide / 2), OVER, DIAL)
    across, levels = JACK_SOCKETS
    pairs, half, line = JACK_FRAMES
    for z in levels:
        for x in across:
            ring_and_hole(made, (x, z), JACK_SOCKET, OVER, 6)
        for x0, x1 in pairs:
            lines_round(made, (x0, z - half, x1, z + half), line, OVER, WHITE)
    for a, b in SQUARE:
        disc(made, (a * JACK_SCREWS[0], b * JACK_SCREWS[1], JACK_SCREW), 1.5 * OVER, 6, SCREW)
    return made.soup()


def jack_places():
    """The place of each jack box. One that stands upright is turned to its left: its right end is above."""
    return [facing(FRAME, middle, *looks, 90.0 if stands else 0.0) for middle, looks, stands in JACKS]


def build_jack_boxes(round_):
    """The jack boxes, those under a desk with the block that joins them with it."""
    one, (wide, back, front) = jack_box(), JACK_BLOCK
    for place, (_, _, stands) in zip(jack_places(), JACKS, strict=True):
        yield one.placed(place)
        if not stands:
            made, top = Parts(), JACK_BODY[1][2]
            heads = [place.world((i * wide, j, top)) for i in (-1, 0, 1) for j in (back, front)]
            high = top + round_.least_over(heads) - JACK_UNDER  # the desk may slope
            made.box((-wide, back, top - 0.001), (wide, front, high), plain(BLACK), ends=(False, False))
            yield made.soup().placed(place)


# ================================================================ keyboards
def build_all_radar_keyboards():
    """The keyboards of the radars without the shared builder's tray: those here lie on a desk or on the author's trays."""
    keys = KeyPicture(left=0.0, wide=KEY_SHEET[0] / 10, size=KEY_SHEET, rows=key_rows())
    paints = replace(DEVICE_PAINTS, metal=KEYS_WITHOUT_TRAY)
    kinds = RadarKeyboards(RADAR_LEFT, keys, ball_right=False), RadarKeyboards(RADAR_RIGHT, keys, ball_right=True)
    made = join([build_radar_keyboards(FRAME, kind, SHEETS, paints) for kind in kinds])
    return made.only(made.paint != KEYS_WITHOUT_TRAY)


def surface_keyboard():
    """A flat body whose top carries the photo, and one raised strip for each row of keys, which carries its part."""
    made, uv, (edge, top) = Parts(), picture_from_above("surface keys", SURFACE_BOX), SURFACE_HIGH
    ring = lambda less, z: level_ring(SURFACE_BOX, less, z)
    made.loft([ring(0.0, 0.0), ring(0.0, edge), ring(top - edge, top)], plain(PANEL), (False, False))
    made.face(ring(top - edge, top), IN_PICTURES, (0, 0, 1), uv)
    (left, right), (head, slope) = SURFACE_BLOCK, SURFACE_KEYS
    for far, near in SURFACE_ROWS:
        box = (left, far, right, near)
        made.loft([level_ring(box, 0.0, top - 0.001), level_ring(box, slope, head)], IN_PICTURES, (False, True), uv)
    return made.soup()


def ball_pad():
    """The pad beside it: a block of plain keys, and a ball that stands half out of a raised field."""
    made, top = Parts(), PAD_HIGH
    made.loft([level_ring(PAD_BOX, 0.0, 0.0), level_ring(PAD_BOX, 0.001, top)], plain(PANEL), (False, True))
    across, along_it, (half, head) = PAD_KEYS
    for i, j in ((i, j) for i in range(len(across)) for j in range(len(along_it))):
        x, y = across[i], along_it[j]
        looks = plain(GREEN if (i, j) in PAD_GREEN else BLACK), None, head - top, 0.0015
        key(made, (x - half, y - half), (x + half, y + half), lambda _: top, looks)
    field, high = PAD_FIELD
    made.loft([level_ring(field, 0.0, top - 0.001), level_ring(field, 0.002, high)], plain(DARK), (False, True))
    middle, radius, rise = PAD_BALL
    upright(made, middle, [(high - 0.001 + rise * math.sin(a), radius * math.cos(a)) for a in np.radians((0, 45))], 10, plain(CREAM))
    return made.soup()


def build_surface_keyboards():
    board, pad = surface_keyboard(), ball_pad()
    return join([one.placed(facing(FRAME, *row)) for one, rows in ((board, SURFACE_KEYBOARDS), (pad, BALL_PADS)) for row in rows])


def build_white_keyboards():
    """The two keyboards of plain keys, the shared one, its body in a paint of this room."""
    made, (theirs, ours) = join([build_flight_keyboard(FRAME, row, CREAM) for row in WHITE_KEYBOARDS]), WHITE_BODY
    made.paint = np.where(made.paint == theirs, ours, made.paint)
    return made


# ================================================================ lamps
def lens_of(row):
    """The middle of a lamp's lens and the way it looks, as build_lamps takes them. row is one of LAMPS."""
    way = normalised(np.array(row[3:]))
    return (*(np.array(row[:3]) + LENS_BEFORE * way), *way)


def lamp(row):
    """A lamp with a neck that ends in its track. The shared one's rim round the lens looks back into the lamp, and here it is turned round."""
    made, spot, way = build_lamps((row,), (NECK_TOP - row[2]) / -row[5], BLACK), np.array(row[:3]), np.array(row[3:])
    at_rim = np.abs((made.corners - spot) @ way).max(1) < GRAIN
    back = at_rim & (np.cross(made.corners[:, 1] - made.corners[:, 0], made.corners[:, 2] - made.corners[:, 0]) @ way < 0)
    made.corners[back], made.normals[back] = made.corners[back][:, ::-1], way
    return made


def build_all_lamps():
    return join([lamp(row) for row in map(lens_of, LAMPS)])


def build_tracks():
    """The two tracks that the author's file leaves out, open above, where they end in the ceiling."""
    (long, half), low = TRACK_HALF, TRACK_FOOT
    for (x, y), (a, b) in TRACKS:
        made = Parts()
        made.box((-half, -long, low), (half, long, CEILING[1]), plain(BLACK), ends=(True, False))
        yield made.soup().placed(facing(FRAME, (x, y, 0.0), AXIS - math.degrees(math.atan2(b, a))))


# ================================================================ machines
def printer_body():
    """The box of a strip printer with its slot, the chute that comes down from it, and behind it the holder of the blank strips."""
    made, (left, back, right, front) = Parts(), PRINTER_BOX
    made.box((left, back, 0.0), (right, front, PRINTER_HIGH), plain(BLACK), ends=(False, True))
    sheet_of(made, (left, 0.0, right, PRINTER_HIGH), front + OVER, SCREW)
    sheet_of(made, PRINTER_SLOT, front + 2 * OVER, DIAL)
    low, high = PRINTER_JOINT
    for x, way in ((left - OVER, -1), (right + OVER, 1)):
        made.face([(x, back, low), (x, front, low), (x, front, high), (x, back, high)], plain(DIAL), (way, 0, 0))
    x0, x1, top = CHUTE
    start, end = (front - 0.002, top), (front + CHUTE_LONG, 0.004)
    for way in (-1, 1):
        thick = way * OVER
        made.face([(x, y, z + thick) for x, (y, z) in ((x0, start), (x1, start), (x1, end), (x0, end))], plain(BLACK), (0, 0, way))
        for x in (x0, x1):
            wall = (start, end, (end[0], end[1] + CHUTE_WALL), (start[0], start[1] + CHUTE_WALL))
            made.face([(x + thick, y, z) for y, z in wall], plain(BLACK), (way, 0, 0))
    made.box(*HOLDER, plain(BLACK), ends=(False, True))
    made.box(*HOLDER_FOOT, plain(BLACK), ends=(False, True))
    y0, z0, y1, z1 = HOLDER_STRIP
    for x, way in ((HOLDER[0][0] - OVER, -1), (HOLDER[1][0] + OVER, 1)):
        made.face([(x, y0, z0), (x, y1, z0), (x, y1, z1), (x, y0, z1)], plain(STRIP_GREEN), (way, 0, 0))
    return made.soup()


def printer_unit(place):
    """The part of a strip printer that leans back over the slot, with its window and its blue key."""
    corners, (forward, up), (thick, lean) = PRINTER_UNIT
    foot, made = facing(FRAME, place.world((0.0, forward, up)), bearing_of(place), lean), Parts()
    plate_on(made, (*corners[0], *corners[1]), -0.006, (thick, 0.003), plain(SCREW))
    (x, z), (wide, high) = PRINTER_WINDOW
    sheet_of(made, (x - wide / 2, z - high / 2, x + wide / 2, z + high / 2), thick + OVER, DIAL)
    (a, b), *size = PRINTER_KNOB
    knob(made, (a, thick, b), size, 8, "#2F4F86")
    return join([made.soup().placed(foot), screen_in(Place(foot.world((0.0, thick, 0.0)), foot.ways), "printer", (x, z), (0.060, 0.024))])


def build_printers():
    """The two printers; the first stands beside its desk on a block of its own."""
    body, (wide, deep, ledge) = printer_body(), PRINTER_BLOCK
    for middle, bearing in PRINTERS:
        place = facing(FRAME, middle, bearing)
        yield body.placed(place)
        yield printer_unit(place)
    (x, y, foot), bearing = PRINTERS[0]
    yield block_under(FRAME, ((x, y), (wide, deep), (ledge, foot + 0.001)), bearing, CONSOLE)


def build_copier():
    """A plain copier: its body with the open bay for paper, a sloped panel, and the head with its feeder."""
    made, (x0, x1), look, back, front = Parts(), COPIER_SIDES, plain(HOUSING), COPIER_BACK, COPIER_FRONT
    (left, foot, right, head), deep, (low, high) = COPIER_BAY, COPIER_BAY_BACK, COPIER_SLOPE
    made.box((x0, back, 0.0), (x1, front, foot), look, ends=(False, True))
    side = ((back, head), (front, head), low, high, (back, high[1]))
    made.prism(side, lambda p, x: (x, p[0], p[1]), (x0, x1), look)
    for one, two in (((x0, back), (left, front)), ((right, back), (x1, front)), ((left, back), (right, deep))):
        made.box((*one, foot), (*two, head), look, ends=(False, False))
    for corner, other in (COPIER_HEAD, COPIER_FEEDER, COPIER_BLOCK):
        made.box(corner, other, look)
    for box in ((x0, 0.0, x1, foot), (x0, foot, left, head), (right, foot, x1, head), (x0, head, x1, low[1])):
        sheet_of(made, box, front + OVER, CREAM)
    on_slope = lambda x, part, over: (x, low[0] + part * (high[0] - low[0]) + over, low[1] + part * (high[1] - low[1]) + over)
    for (a, b, near, far), over, paint in (((x0, x1, 0.0, 1.0), 1, CREAM), (COPIER_DISPLAY, 2, BLACK), (COPIER_BUTTONS, 2, BLACK)):
        made.face([on_slope(x, part, over * OVER) for x, part in ((a, near), (b, near), (b, far), (a, far))], plain(paint), (0, 1, 1))
    a, b, c, d = COPIER_DOOR
    border(made, COPIER_DOOR, (a + 0.003, b + 0.003, c - 0.003, d - 0.003), front + 2 * OVER, HOUSING)
    sheet_of(made, COPIER_SLIT, front + 2 * OVER, DARK)
    ((a, low_z), (b, high_z)), (y0, y1), thick = COPIER_LEAF
    made.loft([[(a, y, low_z), (b, y, high_z), (b, y, high_z + thick), (a, y, low_z + thick)] for y in (y0, y1)], look)
    return made.soup().placed(facing(FRAME, *COPIER))


# ================================================================ small devices
def clock_box():
    """A clock's flat dark body with its pale front, the window of the digits and four knobs, about the middle of the body."""
    made, front = Parts(), CLOCK_BODY[1][1]
    made.box(*CLOCK_BODY, plain(BLACK))
    sheet_of(made, CLOCK_FACE, front + OVER, SCREW)
    sheet_of(made, CLOCK_WINDOW, front + 2 * OVER, BLACK)
    for x, z, *size in CLOCK_KNOBS:
        knob(made, (x, front, z), size, 8, BLACK)
    return made.soup()


def build_clocks(round_):
    """The clocks: the first on a post, the second on the knob unit under it, the third held by a short bar."""
    one = clock_box()
    places = [facing(FRAME, middle, *looks) for middle, looks in CLOCKS]
    for place in places:
        yield one.placed(place)
        front = Place(place.world((0.0, CLOCK_BODY[1][1] + 2 * OVER, 0.0)), place.ways)
        yield screen_in(front, "clock", *CLOCK_DIGITS)
    yield stand_under(places[0], STANDS["clock"], round_, BLACK)
    made, back = Parts(), CLOCK_BODY[0][1]
    made.box((-0.045, back - CLOCK_BAR, -0.012), (0.045, back + 0.010, 0.012), plain(BLACK))
    yield made.soup().placed(places[2])


def build_wind_shear(round_):
    """The pale wind shear box: a dark screen, a flap with a grey bar, a speaker with its slits and a red button."""
    place, made, (left, foot, right, head) = facing(FRAME, *SHEAR[:1], *SHEAR[1]), Parts(CREAM), SHEAR_FLAP
    framed(made, SHEAR_FRAME, SCREEN)
    sheet_of(made, SHEAR_FRAME[0], SHEAR_FRAME[2][0], CREAM, way=-1)
    border(made, SHEAR_FLAP, (left + 0.0015, foot + 0.0015, right - 0.0015, head - 0.0015), OVER, HOUSING)
    made.box(*SHEAR_BAR, plain(SCREW))
    made.box(*SHEAR_BUTTON, plain(RED))
    x, z, radius = SHEAR_SPEAKER
    for off in np.linspace(-0.8, 0.8, 6) * radius:
        long, a = math.sqrt(radius**2 - off**2), math.sqrt(0.5)
        ends = [(off * a + s * long * a + t * a * 0.0014, off * a - s * long * a + t * a * 0.0014) for s, t in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        made.face([(x + u, OVER, z + v) for u, v in ends], plain(DIAL), (0, 1, 0))
    return join([made.soup().placed(place), screen_in(place, "wind shear", *SHEAR_SCREEN), stand_under(place, STANDS["wind shear"], round_, BLACK)])


def time_stamp():
    """A time stamp: a dark round-backed body on its base, a pale cover over its right part, and a small window."""
    made, spot = Parts(), lambda p, x: (x, p[0], p[1])
    made.prism(STAMP_SIDE, spot, (-STAMP_HALF, STAMP_HALF), plain(BLACK))
    over = STAMP_COVER_OVER
    cover = [(y + over * np.sign(y), z + over) for y, z in STAMP_SIDE[6:11]]
    made.prism((*cover, (cover[-1][0], cover[-1][1] - 0.012), (cover[0][0] - 0.012, cover[0][1])), spot, STAMP_COVER, plain(WHITE))
    (x0, x1), edge, (start, end) = STAMP_WINDOW
    one, two = np.array(STAMP_SIDE[edge]), np.array(STAMP_SIDE[edge + 1])
    for a, b, paint in ((start, 0.5, STAMP_BLUE), (0.5, end, SCREEN)):
        (y0, z0), (y1, z1) = one + a * (two - one), one + b * (two - one)
        made.face([(x0, y0, z0 + over), (x1, y0, z0 + over), (x1, y1, z1 + over), (x0, y1, z1 + over)], plain(paint), (0, 0, 1))
    return made.soup()


def orange_box():
    made, front = Parts(), ORANGE_BODY[1][1]
    made.box(*ORANGE_BODY, plain(PANEL))
    plate_on(made, ORANGE_FACE, front - 0.001, (0.0025, 0.0), plain(ORANGE_PAINT))
    sheet_of(made, ORANGE_DISPLAY, 0.0025 + OVER, DARK)
    across, up, half = ORANGE_KEYS
    for x in across:
        plate_on(made, (x - half, up - half, x + half, up + half), front, (0.0045, 0.0), plain(BLACK))
    return made.soup()


def build_small_devices(round_):
    stamp = time_stamp()
    stamps = [stamp.placed(facing(FRAME, *row)) for row in STAMPS]
    return join([*build_clocks(round_), build_wind_shear(round_), *stamps, orange_box().placed(facing(FRAME, *ORANGE))])


# ================================================================ what lies on the desks
def lying(at, bearing, z):
    """The place of a flat thing that lies with its face up. Its own up is away from its reader."""
    return facing(FRAME, (*at, z), bearing, 90.0)


def build_clipboard(round_):
    """A board with round corners and its clip: a bar on the paper and a lever that stands off."""
    (wide, high, radius), made, metal = CLIPBOARD_SIZE, Parts(), f"cab_metal {METAL}"
    x, z = wide / 2 - radius, high / 2 - radius
    corners = ((x, z, 0), (-x, z, 90), (-x, -z, 180), (x, -z, 270))
    rim = [(a + radius * math.cos(t), b + radius * math.sin(t)) for a, b, q in corners for t in np.radians((q, q + 45, q + 90))]
    made.loft([[(x, y, z) for x, z in rim] for y in (-CLIPBOARD_THICK, 0.0)], plain(BOARD), (False, False))
    for one, two in pairwise([*rim, rim[0]]):  # from the middle out, or its shading would show a crease
        made.face([(0.0, 0.0, 0.0), (one[0], 0.0, one[1]), (two[0], 0.0, two[1])], plain(BOARD), (0, 1, 0))
    made.box(*CLIP_BAR, metal)
    made.loft([[(x, y + d, z) for d, z in ((0, -half), (0, half), (CLIP_THICK, half), (CLIP_THICK, -half))] for x, y, half in CLIP_LEVER], metal)
    at, bearing = CLIPBOARD
    level = lying(at, bearing, 0.0)
    return made.soup().placed(lying(at, bearing, round_.highest(level, (wide, high)) + CLIPBOARD_THICK + 0.0003))


def table_over(size):
    """The place in its sheet of each point of a paper that shows the whole table."""
    return picture_over(SHEETS, "paper table", size)


def plan_over(size):
    """The same for one that shows as much of the plan as has its own shape, so that the runways keep their bearings."""
    place, (wide, high) = picture_place(SHEETS, "paper plan"), PLACES["paper plan"][2:]
    shape = size[0] / size[1] / (wide / high)
    across, up = min(shape, 1.0), min(1 / shape, 1.0)
    return lambda p: place(0.5 + across * p[0] / size[0], 0.5 + up * p[2] / size[1])


def build_papers(round_):
    """The papers and the card with two dark fields. Where two overlap, the later one lies on top."""
    for k, (_, picture, at, (wide, high), bearing) in enumerate(PAPERS):
        z = round_.highest(lying(at, bearing, 0.0), (wide, high)) + PAPER_OVER + (k % 3) * PAPER_OTHER
        uv = {"paper plan": plan_over, "paper table": table_over}[picture]((wide, high)) if picture else None
        yield upright_face((wide, high), 0.0, IN_PICTURES if picture else plain(WHITE), uv).placed(lying(at, bearing, z))
    at, (wide, high), bearing, fields = FIELDS
    made = Parts()
    sheet_of(made, (-wide / 2, -high / 2, wide / 2, high / 2), 0.0, WHITE)
    for box in fields:
        sheet_of(made, box, OVER, DARK)
    yield made.soup().placed(lying(at, bearing, round_.highest(lying(at, bearing, 0.0), (wide, high)) + PAPER_OVER))


def handset():
    """A small pale device with a dark display and twelve keys on its sloped top."""
    made, (y0, z0), (y1, z1) = Parts(), HANDSET_SIDE[3], HANDSET_SIDE[2]
    made.prism(HANDSET_SIDE, lambda p, x: (x, p[0], p[1]), (-HANDSET_HALF, HANDSET_HALF), plain(CREAM))
    top = lambda x, part: (x, y0 + part * (y1 - y0), z0 + part * (z1 - z0) + OVER)
    spots = lambda left, right, far, near: [top(left, far), top(right, far), top(right, near), top(left, near)]
    field = lambda *box, paint: made.face(spots(*box), plain(paint), (0, 0, 1))
    field(*HANDSET_DISPLAY, paint=DARK)
    across, rows, (half, deep) = HANDSET_KEYS
    for x in across:
        for far in rows:
            field(x - half, x + half, far, far + 2 * deep, paint=HOUSING)
    return made.soup()


def build_strips(round_):
    """Everything small that lies on the desks: papers, a card, the strips' holders and the pale device."""
    yield from build_papers(round_)
    (wide, deep, high), inset = HOLDER_SIZE, HOLDER_IN
    for middle, bearing, paint, strip in HOLDERS:
        made, box = Parts(), (-wide / 2, -deep / 2, wide / 2, deep / 2)
        made.loft([level_ring(box, 0.0, 0.0), level_ring(box, 0.002, high)], plain(paint), (False, True))
        made.face(level_ring(box, inset, high + OVER), plain(strip), (0, 0, 1))
        yield made.soup().placed(facing(FRAME, middle, bearing))
    yield handset().placed(facing(FRAME, *HANDSET))


def build_devices(room):
    """Every group of devices by its name. room is what stands round them, as finished triangles."""
    round_ = Round(room.corners)
    return build_screens(round_) | {
        "arms": join(build_arms()),
        "voice panels": join(build_voice_panels(round_)),
        "knob units": join(build_knob_units(round_)),
        "jack boxes": join(build_jack_boxes(round_)),
        "radar keyboards": build_all_radar_keyboards(),
        "surface keyboards": build_surface_keyboards(),
        "white keyboards": build_white_keyboards(),
        "lamps": build_all_lamps(),
        "strip printers": join(build_printers()),
        "copier": build_copier(),
        "small devices": build_small_devices(round_),
        "clipboard": build_clipboard(round_),
        "strips": join(build_strips(round_)),
    }


# ================================================================ pictures
def draw_images(photos, too_bright):
    """Every image of the cab by its name. photos holds the picture that cab_cut.py kept, by its number.

    too_bright makes one pixel of the small screens lighter than any may be, to prove the gate of the light.
    """
    small = draw_screens(None, SHEETS.screens, PLACES, "")
    draw_wind_shear(small, PLACES["wind shear"])
    if too_bright:
        small.pixels[0, 0] = textures.rgb(LIGHTEST) + 1 / 255
    kinds = {"radar": draw_radar_screen, "surface": draw_surface, "taxi": draw_taxi, "cameras": draw_cameras, "list": draw_list}
    kinds |= {"runways": draw_runway_lights, "taxiways": draw_taxiway_lights, "flow": draw_traffic, "weather": draw_weather, "wind": draw_wind}
    kinds |= {"info": draw_information, "clearance": lambda size: draw_clearance(size[0]), "desk": lambda size: draw_desk(size[0])}
    screens = {name: kinds[name](size) for name, size in SCREEN_PICTURES.items()} | {"screens": small}
    paints = TilePaints(CARPET_PAINTS, GRANITE, GRANITE, CEILING_PAINT, CEILING_LINE_PAINT)
    tiles = {"carpet": draw_tiles(paints, TILES)["carpet"], "laminate": draw_granite(), "ceiling": draw_ceiling()}
    papers = {"radar keys": draw_radar_keys, "paper plan": draw_plan, "paper table": draw_table}
    found = {"surface keys": calmed(photos[str(KEPT)] / 255)} | {name: draw(*PLACES[name][2:]).pixels for name, draw in papers.items()}
    return draw_all({name: made.pixels for name, made in screens.items()} | tiles, {"pictures": draw_pictures(found, SHEETS).pixels})


def pictures_for(name, images):
    """The images as one monitor takes them: a material finds its picture by the last word of its name, and two of the same kind differ."""
    return images | {kind_of(name): images[PICTURE_OF[name]]} if name in PICTURE_OF else images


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
    """How many times as wide as high the screens of a kind are, the middle one of them. A picture is stretched to that, whatever its pixels."""
    return float(np.median([wide / high for name, (_, (wide, high), _) in MONITORS.items() if kind_of(name) == kind]))


def spot(made, middle, across, shape, paint):
    """A square dot as it shows on a screen, which is shape times as wide as high; middle and across are in pixels."""
    (x, y), stretch = middle, math.sqrt(shape * made.pixels.shape[0] / made.pixels.shape[1])
    wide, high = across / stretch / 2, across * stretch / 2
    made.box((x - wide, y - high, x + wide, y + high), paint)


def filled(made, points, paint):
    """A filled outline with soft edges, its corners in pixels."""
    high, wide = made.pixels.shape[:2]
    y, x = np.mgrid[:high, :wide] + 0.5
    within, closed = np.zeros((high, wide), bool), [*points, points[0]]
    for (x0, y0), (x1, y1) in pairwise(closed):
        if y0 != y1:
            within ^= ((y0 > y) != (y1 > y)) & (x < x0 + (y - y0) * (x1 - x0) / (y1 - y0))
    made.pixels[within] = textures.rgb(paint)
    made.line(closed, 1.0, paint)


# ================================================================ the airfield on the maps
def runway_ends(name):
    """Both ends of a runway in metres east and north."""
    return np.array([[far * math.sin(math.radians(b)), far * math.cos(math.radians(b))] for b, far in RUNWAY_ENDS[name]])


def field_on(field, shape, size):
    """The function that turns metres east and north of the tower into pixels of a map. field says how the map shows the airfield, shape how many
    times as wide as high it is where it hangs, size its pixels."""
    ((left, top), across, up), (wide, high) = field, size
    c, s = math.cos(math.radians(up)), math.sin(math.radians(up))
    return lambda east, north: ((left + (east * c - north * s) / across) * wide, (top - (east * s + north * c) * shape / across) * high)


def taxiways():
    """The middle lines of the taxiways, two points each in metres: one along both sides of each pair of runways, and those square across it."""
    lines = []
    for one, two in (map(runway_ends, pair) for pair in RUNWAY_PAIRS):
        way = normalised(one[1] - one[0])
        out = np.array([-way[1], way[0]])
        out *= math.copysign(1.0, out @ (one.mean(0) - two.mean(0)))
        sides = one + TAXIWAY_OFF * out, two - TAXIWAY_OFF * out
        along_it = [(side - sides[0][0]) @ way for side in sides]
        start, end = max(a.min() for a in along_it), min(a.max() for a in along_it)  # as far as both sides run
        lines += sides
        for far in start + TAXIWAYS_ACROSS * (end - start):
            spot_ = sides[0][0] + far * way
            lines.append((spot_, spot_ + ((sides[1][0] - spot_) @ out) * out))
    return lines


def draw_lines(made, at, lines, wide, paint):
    for line in lines:
        made.line([at(*point) for point in line], wide, paint)


def draw_terminals(made, at, paint):
    for start, end, wide in TERMINALS:
        a, b = np.array(start, float), np.array(end, float)
        side = normalised(b - a)[::-1] * (-wide / 2, wide / 2)
        filled(made, [at(*p) for p in (a - side, b - side, b + side, a + side)], paint)


def draw_surface(size):
    """The surface radar: the airfield with the bay, and targets without a name."""
    (ground, water, blocks, rim, runway), at = SURFACE_PAINTS, field_on(SURFACE_FIELD, shape_of("surface"), size)
    made = Sheet(*size, ground)
    filled(made, [at(*p) for p in BAY], water)
    draw_terminals(made, at, blocks)
    for wide, paint in zip(SURFACE_RUNWAY, (rim, runway), strict=True):
        draw_lines(made, at, map(runway_ends, RUNWAY_ENDS), wide, paint)
    for target in FIELD_TARGETS:
        spot(made, at(*target), SURFACE_TARGET, shape_of("surface"), LIGHTEST)
    return made


def draw_taxi(size):
    """The taxi map: the same field in greys, turned so that the 28s lie level, and four fields of colour at the left edge."""
    (ground, taxiway, runway), (narrow, broad), at = TAXI_PAINTS, TAXI_WIDE, field_on(TAXI_FIELD, shape_of("taxi"), size)
    made = Sheet(*size, ground)
    draw_terminals(made, at, taxiway)
    draw_lines(made, at, taxiways(), narrow, taxiway)
    draw_lines(made, at, map(runway_ends, RUNWAY_ENDS), broad, runway)
    part, (left, top, right, high, step) = made.part(0, 0, *size), TAXI_COLUMN
    for k, paint in enumerate(TAXI_FIELDS):
        made.box((*part(left, top + k * step), *part(right, top + k * step + high)), paint)
    return made


def draw_runway_lights(size):
    """The shared screen of the airfield lights. It draws a square, so the runways come to it as much longer as the screen presses them together."""
    ends = [runway_ends(name) * (1, shape_of("lights")) for name in RUNWAY_ENDS]
    return draw_lights(size[0], [[(math.degrees(math.atan2(x, y)), math.hypot(x, y)) for x, y in pair] for pair in ends], LIGHTS_ROOM)


def draw_taxiway_lights(size):
    """The taxiways' lights: green lines between dim runways, and the same two columns of keys as beside the runways' lights."""
    (ground, runway, taxiway, keys), (broad, narrow) = TAXIWAY_PAINTS, TAXIWAY_WIDE
    made, at = Sheet(*size, ground), field_on(LIGHTS_FIELD, shape_of("lights"), size)
    draw_lines(made, at, map(runway_ends, RUNWAY_ENDS), broad, runway)
    draw_lines(made, at, taxiways(), narrow, taxiway)
    part, (left, top, (wide, high), (across, down)) = made.part(0, 0, *size), TAXIWAY_KEYS
    for k in range(16):
        x, y = left + across * (k % 2), top + down * (k // 2)
        made.box((*part(x, y), *part(x + wide, y + high)), taxiway if k in (0, 3, 6, 7, 12) else keys)
        made.box((*part(x + 0.018, y + 0.034), *part(x + 0.064, y + 0.046)), ground)
    return made


# ================================================================ the other screens
def dashes(start, end, dash, gap):
    """The pieces of a dashed line, each two points."""
    long = np.linalg.norm(end - start)
    way = (end - start) / long
    return [np.array([start + s * way, start + min(s + dash, long) * way]) for s in np.arange(0, long, dash + gap)]


def draw_radar_screen(size):
    """The approach radar: a half ring, a coast, two courses and the runways, with targets that have no callsign."""
    (ground, ink, target), shape, scale = RADAR_PAINTS, shape_of("radar"), np.array(size)
    made, (middle, radius, ends) = Sheet(*size, ground), RADAR_ARC
    seen_ = [np.array(end) - middle for end in ends]
    start, end = (math.atan2(-y, x * shape) % (2 * math.pi) for x, y in seen_)
    turns, around = np.linspace(start, end, 49), np.linspace(0, 2 * np.pi, 17)
    round_ = lambda spot_, r, t: np.array(spot_) + r * np.column_stack([np.cos(t) / shape, -np.sin(t)])
    lines = [round_(middle, radius, turns), *map(np.array, RADAR_LINES), *(round_(spot_, RADAR_RING, around) for spot_ in RADAR_RINGS)]
    for one, two in np.array(RADAR_COURSES):
        lines += dashes(one, two, *RADAR_DASH)
    for line in lines:
        made.line(line * scale, RADAR_LINE, ink)
    draw_lines(made, field_on(RADAR_FIELD, shape, size), map(runway_ends, RUNWAY_ENDS), RADAR_RUNWAY, ink)
    for x, y in np.array(RADAR_TARGETS) * scale:
        spot(made, (x, y), 8, shape, target)
        made.box((x + 12, y - 12, x + 42, y - 8), target)
    return made


def draw_information(size):
    """The shared information screen, with a tower's name too long for it, which is drawn over it narrowed to fit."""
    made, corners = draw_info(size[0], " "), [c * size[0] for c in TOWER_NAME_BOX]
    high, narrow = fitted((corners[2] - corners[0], corners[3] - corners[1]), TOWER_NAME_HIGH, TOWER_NAME, 0.74)
    made.middle(corners, high, TOWER_NAME, AMBER, narrow)
    return made


def draw_traffic(size):
    """The traffic map: a coast, four courses that meet, with dots on them, an empty field and two upright scales."""
    made, shape = Sheet(*size, FLOW_GROUND), shape_of("flow")
    at = made.part(0, 0, *size)
    made.line([at(*p) for p in FLOW_COAST], 1.6, "#8F9498")
    meet = np.array(FLOW_MEET)
    for start in np.array(FLOW_FROM):
        made.line([at(*start), at(*meet)], 1.0, "#5A7486")
        for part in FLOW_DOTS:
            spot(made, at(*(start + part * (meet - start))), 5, shape, "#4C9A54")
    made.ring((*at(*FLOW_FIELD[:2]), *at(*FLOW_FIELD[2:])), 1.0, "#6A7680")
    for k, x in enumerate(FLOW_UPRIGHTS):
        made.line([at(x, 0.48), at(x, 0.95)], 1.0, "#8F9498")
        for i, y in enumerate(np.linspace(0.49, 0.94, 14)):
            right, paint = x + 0.026 + 0.012 * ((i * 3 + k) % 3), FLOW_TICKS[(i * 2 + k * 3) % len(FLOW_TICKS)]
            made.box((*at(x + 0.008, y - 0.007), *at(right, y + 0.007)), paint)
    return made


def draw_weather(size):
    """The weather map: a net of thin lines and patches of rain with cores, over no country."""
    made, (across, down), side = Sheet(*size, "#0A0C10"), WEATHER_NET, size[0]
    for k in range(1, across):
        made.line([(k / across * side, 0), (k / across * side, side)], 1.0, "#4A5256")
    for k in range(1, down):
        made.line([(0, k / down * side), (side, k / down * side)], 1.2, "#4A5256")
    y, x = (np.mgrid[:side, :side] + 0.5) / side
    near = [np.exp(-(((x - left) / wide) ** 2) - ((y - top) / high) ** 2) for left, top, wide, high in WEATHER_PATCHES]
    wide = round(side * shape_of("weather"))  # drawn as wide as the screen shows it and then drawn together, or the patches would be stretched
    cloud = waves((side, wide), WEATHER_SEED, WEATHER_WAVES, None)[:, np.arange(side) * wide // side]
    rain = np.max(near, axis=0) * (1.0 + WEATHER_ROUGH * cloud) - 0.55
    made.pixels[rain > 0] = textures.rgb("#2C7A34")
    made.pixels[rain > WEATHER_CORE] = textures.rgb(AMBER)
    return made


def draw_wind(size):
    """The wind display: a ring with a needle, three figures, and rows of bars."""
    (ground, ink, needle), ((x, y), radius), shape = WIND_PAINTS, WIND_RING, shape_of("wind")
    made, side = Sheet(*size, ground), size[0]
    on = lambda bearing, r: ((x + r * math.sin(math.radians(bearing)) / shape) * side, (y - r * math.cos(math.radians(bearing))) * side)
    made.line([on(b, radius) for b in range(0, 361, 6)], 2.5, ink)
    for bearing in range(0, 360, 30):
        made.line([on(bearing, radius * (0.80 if bearing % 90 else 0.72)), on(bearing, radius)], 2.0, ink)
    made.line([on(WIND_FROM, 0), on(WIND_FROM, 0.92 * radius)], 6.0, needle)
    for words, (left, top), high in WIND_WORDS:
        made.text((left * side, top * side), high, words, ink, 0.80)
    made.writing([c * side for c in WIND_ROWS], 2, GREY_BAR, 0.45)
    return made


def draw_apron(size, view):
    """A camera's grey view of an empty apron: sky, a long low terminal, and stands with nothing on them."""
    (horizon, (start, end, tall), (middle, spread)), (wide, high) = view, size
    made, rows = Sheet(wide, high, "#565B5E"), (np.arange(high) + 0.5) / high
    shades = np.interp(rows, (0.0, horizon, horizon + 1e-6, 1.0), (0.41, 0.48, 0.36, 0.29))
    made.pixels[:] = shades[:, None, None] * np.array([0.965, 1.0, 1.01])
    at, foot = made.part(0, 0, wide, high), horizon + 0.05
    band = lambda x0, y0, x1, y1, paint: made.box((*at(x0, foot - y0 * tall), *at(x1, foot - y1 * tall)), paint)
    band(start, 1.0, end, 0.0, "#4E5356")
    band(start, 1.0, end, 0.90, "#666B6D")
    band(start, 0.68, end, 0.38, "#33383C")
    for x in np.arange(start + 0.02, end, 0.045):
        band(x, 0.68, x + 0.006, 0.38, "#4E5356")
    band(start, 0.20, end, 0.0, "#3A3F43")
    near = lambda x: middle + (x - middle) * spread
    made.line([at(0, foot + 0.03), at(1, foot + 0.03)], 1.2, "#6A6F71")
    for x in APRON_STANDS:
        made.line([at(x, foot + 0.06), at(near(x), 1.0)], 1.8, "#7A7F80")
        made.line([at(x - 0.018, foot + 0.08), at(x + 0.018, foot + 0.08)], 1.6, "#7A7F80")
        made.line([at(x + 0.08, foot + 0.04), at(near(x + 0.08), 1.0)], 1.2, "#3E4346")
    return made


def draw_cameras(size):
    """Four such views, two beside two, with a dark joint between them."""
    made, (wide, high) = Sheet(*size, DIAL), (side // 2 - CAMERA_JOINT for side in size)
    for k, view in enumerate(APRONS):
        made.paste((k % 2) * (size[0] - wide), (k // 2) * (size[1] - high), draw_apron((wide, high), view).pixels)
    return made


def draw_list(size):
    """The arrivals' list: upright lines with short bars on both sides of each, in two paints and without a letter."""
    (line, *bars), made = LIST_PAINTS[1:], Sheet(*size, LIST_PAINTS[0])
    at, step = made.part(0, 0, *size), 0.92 / LIST_BARS
    for k, x in enumerate(LIST_LINES):
        made.line([at(x, 0.03), at(x, 0.97)], 1.2, line)
        for row in range(LIST_BARS):
            turn, y = (row * 3 + k * 5) % 7, 0.04 + (row + 0.3) * step
            long, side = 0.035 + 0.006 * turn, 1 if (row + k) % 2 else -1
            near, far = sorted((x + side * 0.008, x + side * (0.008 + long)))
            made.box((*at(near, y), *at(far, y + 0.4 * step)), bars[turn % 2])
    return made


def draw_wind_shear(sheet, place):
    """The red lines of the wind shear's display in its place on a sheet: left, top, width and height in pixels."""
    left, top, wide, high = place
    sheet.box((left - 3, top - 3, left + wide + 3, top + high + 3), DIGIT_GROUND)
    step = high / len(SHEAR_LINES)
    for k, runway in enumerate(SHEAR_LINES):
        for x, words in zip(SHEAR_AT, (runway, SHEAR_SAYS), strict=True):
            sheet.text((left + x, top + (k + 0.5) * step - SHEAR_HIGH / 2), SHEAR_HIGH, words, DIGIT_RED)


# ================================================================ papers, keys and what tiles
def draw_plan(wide, high):
    """A sheet with the four runways, north up, the terminals and three grey bars. Nothing on it can be read."""
    made, at = Sheet(wide, high, WHITE), field_on(PLAN_FIELD, wide / high, (wide, high))
    draw_terminals(made, at, PLAN_BLOCKS)
    draw_lines(made, at, map(runway_ends, RUNWAY_ENDS), PLAN_THICK, PLAN_INK)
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


def draw_ceiling():
    """One dark tile of the ceiling with the pale grid along two of its edges."""
    made, wide = Sheet(CEILING_SIDE, CEILING_SIDE, CEILING_PAINT), CEILING_LINE / TILES["ceiling"][0] * CEILING_SIDE
    made.box((0, 0, CEILING_SIDE, wide), CEILING_LINE_PAINT)
    made.box((0, 0, wide, CEILING_SIDE), CEILING_LINE_PAINT)
    return made.pixels


def look_places():
    """Where one stands to find what nobody sees, the controller's place first."""
    x, y, z = (a.ravel() for a in np.meshgrid(LOOK_GRID, LOOK_GRID, LOOK_HEIGHTS))
    in_column = np.all([(v > low) & (v < high) for v, low, high in zip((x, y), COLUMN[0], COLUMN[1], strict=False)], axis=0)
    room = np.column_stack([x, y, z])[(np.hypot(x, y) < LOOK_REACH) & ~in_column]
    ring = [LOOK_RING * ray(FRAME, bearing, 0) + [0, 0, high] for bearing in range(0, 360, 30) for high in LOOK_RING_HEIGHTS]
    return np.array([EYE, *room, *ring])


def spots_on(corners):
    """Places spread over a triangle, none on its edges."""
    n = int(np.clip(np.ceil(np.linalg.norm(np.roll(corners, -1, 0) - corners, axis=1).max() / LOOK_STEP), 2, LOOK_FINEST))
    parts = [((i + 1 / 3) / n, (j + 1 / 3) / n) for i in range(n) for j in range(n - i)]
    return [corners[0] + (corners[1] - corners[0]) * a + (corners[2] - corners[0]) * b for a, b in parts]


def reaches(tree, spot, place):
    """Whether one sees a spot from a place, as the app draws: through the backs of faces."""
    way = views.Vector(place - spot)
    left = way.length
    way.normalize()
    start = views.Vector(spot) + way * LOOK_CLEAR
    while left > LOOK_CLEAR:
        point, normal, _, far = tree.ray_cast(start, way, left)
        if point is None:
            return True
        if normal.dot(way) > 0:
            return False
        start, left = point + way * LOOK_CLEAR, left - far - LOOK_CLEAR
    return True


def normals_of(corners):
    """The way each triangle looks."""
    return normalised(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]))


def joint_walls(corners):
    """Which triangles are upright walls between two boards: up to JOINT_WALL high, hung from an edge where two level faces meet."""
    face, turns = normals_of(corners), ((0, 1, 2), (1, 2, 0), (2, 0, 1))
    ends = [[tuple(spot) for spot in one] for one in corners.round(4).tolist()]
    level = {(ends[k][i], ends[k][j]) for k in np.flatnonzero(face[:, 2] > LEVEL) for i, j, _ in turns}
    joints = {edge for edge in level if edge[::-1] in level}
    hangs = lambda one: any((one[i], one[j]) in joints and one[low][2] < one[i][2] for i, j, low in turns)
    low_walls = (np.abs(face[:, 2]) < STEEP) & (np.ptp(corners[..., 2], axis=1) < JOINT_WALL)
    return low_walls & np.array([hangs(one) for one in ends])


def covers(corners):
    """What hides a face, as things stand and with each triangle moved by LOOK_APART: how far it is moved, and the tree."""
    return [(apart, tree_of(corners + apart * normals_of(corners)[:, None])) for apart in (0.0, LOOK_APART)]


def seen_from(trees, corners, places):
    """Whether one sees a triangle from any of these places, whichever of the trees from covers is asked."""
    face = normals_of(corners[None])[0]
    before = places[(places - corners[0]) @ face > LOOK_CLEAR]
    sees = lambda apart, tree: any(reaches(tree, spot, place) for spot in spots_on(corners + 2 * apart * face) for place in before)
    return all(sees(*one) for one in trees)


def without_hidden(soup, about):
    """The triangles but for those over LOOK_OVER that nobody sees from any of look_places. about are the corners of all that hides them.

    Of joint walls only those stay that the controller sees.
    """
    trees, places = covers(about), look_places()
    kept = soup.only(np.array([one[:, 2].min() < LOOK_OVER or seen_from(trees, one, places) for one in soup.corners]))
    inner = joint_walls(kept.corners)
    for i in np.flatnonzero(inner):
        inner[i] = not seen_from(trees, kept.corners[i], places[:1])
    print("HIDDEN", len(soup) - len(kept), "and", int(inner.sum()), "joint walls of", len(soup))
    return kept.only(~inner)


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


# ================================================================ the whole
def build_kept(cut):
    """Every group of his that is cut and mended, by its name."""
    made = {"room": build_room(cut), "louvres": build_louvres(cut), "sink": build_sink(cut), "portable radio": build_radio(cut)}
    made |= {"microwave": build_microwave(FRAME, cut, MICROWAVE, METAL), "fire alarm": build_alarm(), "binoculars": finish(*cut.part("binoculars"))}
    made |= {name: finish(*cut.part(name), CUT_TO[name]) for name in ("red telephone", "black handset", "coffee machine")}
    made["desk telephones"] = join([finish(*cut.part("desk telephones", m), CUT_TO["desk telephones"]) for m in (0, 1)])
    made["room"] = join([made["room"], finish(*cut.part("tracks"))])
    return made


def build(cut, left_out, cut_chairs):
    """Every group of the cab as finished triangles by its name, and the picture of each monitor by its own.

    left_out is the bearing of a side of the shelf to leave out, or None. With cut_chairs the chairs stay as cab_cut.py left them.
    """
    sort_room(cut)
    made = build_kept(cut) | {"shelf": join([build_shelf(left_out), *build_tracks()])}
    made |= build_devices(join([made[name] for name in ("room", "louvres", "shelf")]))
    found = pegs(join(made.values()))
    for one in found:
        print("PEG at", one.corners.reshape(-1, 3).mean(0).round(3).tolist(), one.paint[0])
    made["room"] = join([made["room"], *found])
    about = np.concatenate([made[name].corners for name in (*LOOKED_AT, "shelf")])
    made |= {name: without_hidden(made[name], about) for name in LOOKED_AT}
    made["chairs"] = finish(*cut.part("chairs")) if cut_chairs else build_all_chairs(cut)  # on the carpet, each in one piece
    monitors = {name: build_monitor(FRAME, MONITORS, name, WHITE) for name in MONITORS}
    return {name: covered(without_needles(once(soup))) for name, soup in made.items()}, monitors


def without_needles(soup):
    """The triangles but for those narrower than NEEDLE."""
    long = np.linalg.norm(np.roll(soup.corners, -1, 1) - soup.corners, axis=2).max(1)
    return soup.only(2 * area(soup.corners) / long > NEEDLE)


# ================================================================ gates
def constants_of(script, names):
    """The values of some constants of another script, which would run if it were imported. A constant may use those before it."""
    found = {}
    for node in (n for n in ast.parse(script.read_text(encoding="utf-8")).body if isinstance(n, ast.Assign)):
        several = isinstance(node.targets[0], ast.Tuple)
        targets = [t.id for t in (node.targets[0].elts if several else node.targets) if isinstance(t, ast.Name)]
        if set(targets) & set(names):
            value = eval(compile(ast.Expression(node.value), script.name, "eval"), {"__builtins__": {}}, found)
            found |= zip(targets, value if several else [value], strict=True)
    return found


def metres_from(origin, place):
    """How far a place lies north and east of another. Both are latitude and longitude in degrees."""
    lat, bend = math.radians(origin[0]), 1 - FLATTENING * math.sin(math.radians(origin[0])) ** 2
    north, east = (math.radians(b - a) for a, b in zip(origin, place, strict=True))
    return north * EARTH * (1 - FLATTENING) / bend**1.5, east * EARTH / math.sqrt(bend) * math.cos(lat)


def from_our_axis(here, place):
    """X and Y of a place, given as latitude and longitude, in cab coordinates, with the GLB's origin standing at here."""
    north, east = metres_from(here, place)
    turn = math.radians(AXIS)
    return np.array([math.cos(turn) * north + math.sin(turn) * east, math.sin(turn) * north - math.cos(turn) * east]) - CAB_FROM_TOWER[:2]


def read(path):
    """The finished GLB in cab coordinates."""
    model = glb.Glb(path)
    model.corners = model.corners - CAB_FROM_TOWER
    return model


def gate_eye(report, cut):
    """The eye is one place in this script, in the cut and in the camera that the tower's script gives the manifest, and so are cab and tower."""
    report.at_most("26 the eye against the cut's, metres", float(np.abs(np.array(EYE) - cut["eye"]).max()), 1e-6)
    bounds = [SHELF[3][0], SHELF[2][0], SHELF[0][1], SHELF[2][1], *CEILING[::-1], *STRIP_FOOT[::-1], STAIR_FLOOR]
    off = float(np.abs(np.array(bounds) - cut["bounds"]).max())
    report.at_most("26 shelf, ceiling, strip and stair's floor against the cut's, metres", off, 1e-6)
    tower = constants_of(Path(__file__).resolve().with_name(TOWER_SCRIPT), FROM_TOWER)
    camera, here = tower["CAMERA"], (ENTRY["position"]["lat"], ENTRY["position"]["lon"])
    seen_at = from_our_axis(here, (camera["lat"], camera["lon"]))
    report.at_most("26 the eye against the tower's camera in the plan, metres", math.dist(seen_at, EYE[:2]), 0.01)
    report.near("26 the camera's height over the carpet", camera["heightAboveGround"] - CARPET_HEIGHT, EYE[2], 1e-6)
    report.at_least("26 the tower's dark lid over the cab's highest point, Z", tower["LID_HEIGHT"] - CARPET_HEIGHT, TOP)
    report.at_least("26 its half width, out past the strip's foot", tower["LID_OUT"], STRIP_FOOT[0])
    stands = tower["LATITUDE"], tower["LONGITUDE"]
    report.at_most("26 the cab's entry from the tower's position, metres", math.hypot(*metres_from(stands, here)), 0.001)
    axis = from_our_axis(here, stands) + tower["CAB_OFFSET"] * ray(FRAME, tower["AXIS"], 0)[:2]
    report.at_most("26 the cab's axis against the tower's, metres", math.hypot(*axis), 0.01)


def gate_piers(report, model):
    """Column and uprights end in the ceiling."""
    found = {"column": boxed(model.corners, *COLUMN)}
    for bearing, (place, (low, high)) in zip(UPRIGHTS, upright_places(), strict=True):
        found[f"upright on {bearing}"] = inside(model.corners, place, (np.array(low) - 0.001, np.array(high) + 0.001))
    for name, mine in found.items():
        report.near(f"8 {name}, its head", model.corners[mine][..., 2].max() if mine.any() else -99.0, CEILING[1], 0.002)


def fronts():
    """What gate 5 looks at: the carpet, the ceiling, and the column."""
    bearing, height, far = COLUMN_LOOK
    over = np.array([*EYE[:2], height])
    return (
        ("straight down from the eye", EYE, (0, 0, -1), "carpet", lambda p: p[2], 0.0, 0.005),
        ("straight up from the eye", EYE, (0, 0, 1), "ceiling", lambda p: p[2], CEILING[1], 0.005),
        (f"level toward bearing {bearing}", over, ray(FRAME, bearing, 0), "cab_plain", lambda p: float(np.linalg.norm(p - over)), far, 0.03),
    )


def things():
    """What gate 13 counts: the place of each thing and, in its own axes, two corners of the box that some part of it fills."""
    ring, places = np.array(FOOT_RING_BOX[:3]) / 2, []
    for x, y, floor, faces in CHAIRS:
        t, (a, b) = math.radians(CHAIR.faces - faces), FOOT_RING_OFF
        middle = x + a * math.cos(t) - b * math.sin(t), y + a * math.sin(t) + b * math.cos(t), FOOT_RING_BOX[3] + floor
        places.append((Place(middle, np.eye(3)), (-ring, ring)))
    lens = np.array([LAMP_BODY[-2][1], 0.0, LAMP_BODY[-2][1]])
    on_desk = lambda rows, box: [(facing(FRAME, *row), box) for row in rows]
    flat_box = lambda box, high: ((*box[:2], 0.0), (*box[2:], high))
    keys = lambda side: ((*sorted((side * BALL_PLATE_WIDE[0], KEY_PLATE_WIDE[1] * side)),), (KEY_PLATE[4][0], BALL_PLATE[0][0]))
    key_box = lambda side: tuple(zip(*keys(side), (0.0, BALL[2] + BALL_HIGH), strict=True))
    unit = lambda third: ((-KNOB_WIDE[third] / 2, KNOB_BACK, -KNOB_HIGH / 2), (KNOB_WIDE[third] / 2, KNOB_RISES, KNOB_HIGH / 2))
    voice = (VOICE_OUTER[0], VOICE_DEPTHS[0], VOICE_OUTER[1]), (VOICE_OUTER[2], VOICE_DEPTHS[1], VOICE_OUTER[3])
    return {
        "chairs": places,
        "lamps": [(along(row[:3], row[3:]), (-lens, lens)) for row in map(lens_of, LAMPS)],
        "radar keyboards": on_desk(RADAR_LEFT, key_box(1)) + on_desk(RADAR_RIGHT, key_box(-1)),
        "surface keyboards": on_desk(SURFACE_KEYBOARDS, flat_box(SURFACE_BOX, SURFACE_KEYS[0])),
        "white keyboards": on_desk(WHITE_KEYBOARDS, WHITE_BOX),
        "voice panels": [(place, voice) for place in voice_places()],
        "knob units": [(facing(FRAME, middle, *looks), unit(third)) for middle, looks, third, _ in KNOB_UNITS],
        "jack boxes": [(place, (JACK_BODY[0], (JACK_BODY[1][0], JACK_CLAMPS_OVER, JACK_BODY[1][2]))) for place in jack_places()],
        "strip printers": on_desk(PRINTERS, flat_box(PRINTER_BOX, PRINTER_HIGH)),
    }


def our_joints(ours, one_too_many):
    """The joints between our tower's panes and, only to prove the gate that looks at them, one more before the threshold of 10R."""
    joints = joints_of(ours, FRAME, GLASS, JOINT_PAINT)
    if not one_too_many:
        return joints
    x, y, _ = np.array(EYE) + WRONG_JOINT[1] * ray(FRAME, WRONG_JOINT[0], 0)
    return np.concatenate([joints, [[(x, y, GLASS.foot[0]), (x, y, GLASS.head)]]])


def gate_tower(report, probe, tower, one_joint_too_many):
    """What cab and tower hide of the runways, each on its own, and how far the thresholds stand beside the tower's joints."""
    runways = lambda hidden: {name: Runway(ends, hidden.get(name, 0), 0.0) for name, ends in RUNWAY_ENDS.items()}
    gate_runways(report, probe, FRAME, runways({}), RUNWAY_STEP)
    ours = tower_in_cab(tower, FRAME, TOWER_AXIS, (TOWER_OFF, 0.0))
    past = {f"{name} past our tower": runway for name, runway in runways(JOINTS_HIDE).items()}
    gate_runways(report, Probe(ours), FRAME, past, RUNWAY_STEP)
    gate_joints(report, our_joints(ours, one_joint_too_many), FRAME, runways({}), THRESHOLD_CLEAR)
    gate_overhead(report, probe, Probe(ours))


def gate_overhead(report, probe, tower):
    """Whoever looks up from the eye meets the cab, never our tower before it."""
    eye, first = np.array(FRAME.eye), []
    far = lambda met: np.inf if met is None else float(np.linalg.norm(met[0] - eye))
    for bearing in range(360):
        for up in np.arange(OPENINGS.up, 90.0, 1.0):
            way = ray(FRAME, bearing, up)
            if far(tower.hit(eye, way)) <= far(probe.hit(eye, way)):
                first.append((bearing, float(up)))
    report.at_most(f"27 looking up from {OPENINGS.up:.0f} degrees on: rays that do not meet the cab before our tower", len(first), 0)
    if first:
        report.note("27 where, first forty", first[:40])


def measure_cab(path, out, tower, one_joint_too_many):
    model = read(path)
    report, probe = measure.Report(), Probe(model)
    groups, paints = (json.loads((out / name).read_text(encoding="utf-8")) for name in ("cab_groups.json", "cab_paints.json"))
    write_images(model, out)
    gate_size(report, model, groups, LIMITS)
    gate_materials(report, model)
    gate_faces(report, model)
    gate_winding(report, probe, fronts())
    gate_closed(report, probe, FRAME, OPENINGS)
    gate_piers(report, model)
    gate_place(report, model, FRAME, GLASS, ROOM)
    report.at_least("9 lowest point", model.corners[..., 2].min(), -2.22)
    for side, down in SIGHT.items():
        gate_sight(report, probe, FRAME, (SIDES.index(side),), down)
    gate_monitors(report, probe, FRAME, MONITORS, FREE_ONE)
    gate_things(report, model, things())
    gate_light(report, model, tuple(MONITORS))
    gate_shading(report, model, paints, WITH_PICTURES)
    gate_pictures(report, np.load(out / "cab-photos.npz"), (KEPT,), READ)
    here = Path(__file__).resolve()
    files = (here, here.with_name("cab_cut.py"), REPO / "scenery" / "KSFO" / "manifest.json")
    gate_words(report, model, {*MATERIALS, *MONITORS, *SCREEN_PICTURES}, out / NAMES, files)
    gate_tower(report, probe, tower, one_joint_too_many)
    gate_eye(report, np.load(out / "cab-cut.npz"))
    report.write(out / "cab_measures.json")
    return report


# ================================================================ stills (brief, "Stills")
LOW_SUN = views.turn_of(255, AXIS), 6
VIEWS = {
    "01_opens_day": seen(FRAME, 118, -4, 60),
    "01_opens_low": seen(FRAME, 118, -4, 60, light=LOW_SUN),
    "01_opens_night": seen(FRAME, 118, -4, 60, night=True),
    "01b_28s_day": seen(FRAME, 28, -4, 60),
    "01b_28s_night": seen(FRAME, 28, -4, 60, night=True),
    "01c_crossing": seen(FRAME, 70, -4, 60),
    "01d_column_day": seen(FRAME, 250, -6, 75),
    "01d_column_night": seen(FRAME, 250, -6, 75, night=True),
    "02_desk_day": seen(FRAME, 70, -27, 60),
    "02_desk_night": seen(FRAME, 70, -27, 60, night=True),
    "06_chair": close(FRAME, (0.75, -1.45, 1.26), (1.945, -1.959, 0.5), 55, (1000, 1000)),
    "07_north_desk": close(FRAME, (1.30, -2.10, 1.57), (2.30, -3.25, 0.90), 75),
    "08_east_corner": close(FRAME, (-1.50, -2.10, 1.57), (-2.60, -2.95, 0.85), 75),
    "09_kitchen": close(FRAME, (1.70, 0.95, 1.67), (2.45, 2.25, 1.05), 80),
    "09b_stair": close(FRAME, (-0.40, 2.10, 1.67), (1.20, 3.20, -0.80), 80),
    "09c_copier": close(FRAME, (-0.90, 2.20, 1.67), (-1.10, 3.70, 1.05), 80),
    "10_column_north": close(FRAME, (1.60, -2.00, 1.57), (0.45, -0.45, 1.30), 75),
    "10b_column_south": close(FRAME, (-2.60, 0.60, 1.57), (-1.00, 0.15, 1.25), 75),
    "12_plan": from_eye(FRAME) | {"eye": (0, 0, 2.7), "yaw": 0, "pitch": -90, "flat": 11.0, "size": (2000, 2000)},
}
VIEWS |= {f"03_turn_{b:03d}": seen(FRAME, b, -12, 62, (1200, 800)) for b in range(10, 360, 30)}
VIEWS |= {f"04_down_{b:03d}": seen(FRAME, b, -50, 80, (1200, 900)) for b in (0, 90, 180, 270)}
VIEWS |= {f"05_up_{b:03d}": seen(FRAME, b, 32, 80, (1200, 900)) for b in (70, 250)}
# Every device from half a metre: those that stand upright square to their face, those on a desk from their reader's side, then the backs.
NEAR = {name.removeprefix("monitor_"): monitor_place(FRAME, SCREENS, name) for name in SCREENS}
NEAR |= {f"voice_{i:02d}": place for i, place in enumerate(voice_places())} | {f"jacks_{i}": place for i, place in enumerate(jack_places())}
NEAR |= {f"knobs_{i:02d}": facing(FRAME, middle, *looks) for i, (middle, looks, *_) in enumerate(KNOB_UNITS)}
NEAR |= {f"clock_{i}": facing(FRAME, middle, *looks) for i, (middle, looks) in enumerate(CLOCKS)}
NEAR |= {"wind_shear": facing(FRAME, SHEAR[0], *SHEAR[1]), "orange_box": facing(FRAME, *ORANGE)}
VIEWS |= {f"14_near_{name}": close(FRAME, at.world((0.0, 0.5, 0.0)), at.point, 68, (640, 480)) for name, at in NEAR.items()}
BACKS = (*(name.removeprefix("monitor_") for name in SCREENS), "voice_00", "voice_11")
BEHIND = {name: facing(FRAME, NEAR[name].point, bearing_of(NEAR[name])) for name in BACKS}
VIEWS |= {f"14_back_{name}": close(FRAME, at.world((0.26, -0.42, 0.24)), at.world((0, 0, -0.06)), 72, (640, 480)) for name, at in BEHIND.items()}
ON_DESKS = {"radar_keys": (*RADAR_LEFT, *RADAR_RIGHT), "surface_keys": SURFACE_KEYBOARDS, "pad": BALL_PADS, "white_keys": WHITE_KEYBOARDS}
ON_DESKS |= {"stamp": STAMPS, "holders": tuple(row[:2] for row in HOLDERS), "handset": (HANDSET,)}
ON_DESKS |= {"clipboard": (((*CLIPBOARD[0], 0.92), CLIPBOARD[1]),)}
OVER_DESK = {f"14_near_{name}_{i}": facing(FRAME, *row) for name, rows in ON_DESKS.items() for i, row in enumerate(rows)}
VIEWS |= {name: close(FRAME, at.world((0.0, 0.34, 0.36)), at.point, 62, (640, 480)) for name, at in OVER_DESK.items()}
MACHINES = {f"14_near_printer_{i}": facing(FRAME, *row) for i, row in enumerate(PRINTERS)}
VIEWS |= {name: close(FRAME, at.world((0.35, 0.55, 0.40)), at.world((0, 0, 0.1)), 62, (640, 480)) for name, at in MACHINES.items()}
HANGING = {f"14_near_lamp_{i:02d}": along(row[:3], row[3:]) for i, row in enumerate(LAMPS)}
VIEWS |= {name: close(FRAME, at.world((0.1, 0.4, 0.1)), at.point, 50, (640, 480)) for name, at in HANGING.items()}
VIEWS |= {"14_near_tan_radio": close(FRAME, (1.15, -0.45, 1.55), (0.78, 0.05, 1.42), 62, (640, 480))}
for ending, light in (("", {}), ("_night", {"night": True})):
    VIEWS |= {f"11_outside_{b:03d}{ending}": outside(FRAME, b, 40.0, EYE[2], **light) for b in (20, 110, 200, 290)}
    VIEWS |= {f"11_outside_far{ending}": outside(FRAME, 118, 300.0, 50.0 - CARPET_HEIGHT, **light)}


def on_our_axis(model, off, path):
    """Writes a copy of a GLB moved so that the cab's axis, which lies off in its own axes, runs through its origin, about which the stills turn."""
    raw = model.read_bytes()
    size = struct.unpack("<I", raw[12:16])[0]
    tree, rest = json.loads(raw[20 : 20 + size]), raw[20 + size :]
    for i in tree["scenes"][0]["nodes"]:
        tree["nodes"][i]["translation"] = [-off[0], -off[2], off[1]]  # a GLB's axes: Y up, Z toward us
    text = json.dumps(tree, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    path.write_bytes(raw[:8] + struct.pack("<II", 20 + len(text) + len(rest), len(text)) + raw[16:20] + text + rest)
    return path


def shade(groups, others):
    """All groups as one, the room first, and its corner shading. The room is shaded as if the groups in FLAT_THINGS were not there.

    A corner of a desk that a paper covers is dark, and would draw a wedge from under its edge. others are the corners of the monitors.
    """
    room, rest = groups["room"], {name: soup for name, soup in groups.items() if name != "room"}
    about = [soup.corners for name, soup in rest.items() if name not in FLAT_THINGS]
    every = join(rest.values())
    shading = [corner_shading(room, np.concatenate([*about, others]), tuple(MONITORS))]
    shading.append(corner_shading(every, np.concatenate([room.corners, others]), tuple(MONITORS)))
    return join([room, every]), np.concatenate(shading)


def make(out, wanted):
    """Builds the cab from what cab_cut.py left, wrong on purpose where a gate is to be proved, and exports it."""
    views.clear_scene()
    left_out = LEFT_OUT if wanted.leave_out_shelf_side else None
    groups, monitors = build(Cut(out / "cab-cut.npz", paint_of), left_out, wanted.cut_chairs)
    if wanted.leave_out_a_lamp:
        lamps = groups["lamps"]
        groups["lamps"] = lamps.only(slice(len(lamps) // len(LAMPS), None))
    if wanted.share_a_monitor_material:
        one, two = list(monitors)[:2]
        monitors[one].material = monitors[two].material
    count = {name: len(soup) for name, soup in groups.items()} | {"monitors": sum(map(len, monitors.values()))}
    (out / "cab_groups.json").write_text(json.dumps(count, indent=1), encoding="utf-8")
    painted = np.concatenate([soup.paint[np.isin(soup.material, ("cab_plain", "cab_metal"))] for soup in groups.values()])
    (out / "cab_paints.json").write_text(json.dumps(sorted(set(painted.tolist()))), encoding="utf-8")
    images, others = draw_images(np.load(out / "cab-photos.npz"), wanted.one_bright_pixel), join(monitors.values()).corners
    made = [to_object("cab", *shade(groups, others), images, PAINTWORK)]
    made += [to_object(name, soup, np.ones((len(soup), 3)), pictures_for(name, images), PAINTWORK) for name, soup in monitors.items()]
    for item in made:
        item.data.transform(views.Matrix.Translation(CAB_FROM_TOWER))
    glb.export(made, out / "cab.glb")
    glb.slim(out / "cab.glb", plain=("cab_plain", "cab_metal"))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--views", default="")
    parser.add_argument("--tower", type=Path, default=REPO / "scenery" / "KSFO" / "tower.glb", help="our tower, with its joints and second glass")
    parser.add_argument("--install", action="store_true", help="also copy the GLB into the mod folder and put its entry in manifest.json")
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLB already in --out")
    parser.add_argument("--draft", action="store_true", help="end well though a gate fails")
    parser.add_argument("--leave-out-shelf-side", action="store_true", help="only to prove the gate that nothing is open downward: it must then fail")
    parser.add_argument("--leave-out-a-lamp", action="store_true", help="only to prove the gate that counts the things: it must then fail")
    parser.add_argument("--share-a-monitor-material", action="store_true", help="only to prove the gate of the monitors: it must then fail")
    parser.add_argument("--one-bright-pixel", action="store_true", help="only to prove the gate of the light: it must then fail")
    parser.add_argument("--joint-before-a-threshold", action="store_true", help="only to prove the gate of the tower's joints: it must then fail")
    parser.add_argument("--cut-chairs", action="store_true", help="with a cut whose winding is wrong on purpose: its chairs cannot be rounded")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    out, tower = wanted.out.resolve(), wanted.tower.resolve()
    path = out / "cab.glb"
    if not wanted.no_build:
        make(out, wanted)
    report = measure_cab(path, out, tower, wanted.joint_before_a_threshold)
    if wanted.views:
        ours = on_our_axis(tower, (TOWER_OFF, 0, 0), out / "tower-for-stills.glb")
        cab = on_our_axis(path, CAB_FROM_TOWER.tolist(), out / "cab-for-stills.glb")
        render(cab, out, wanted.views.split(","), Stage(FRAME, ours, TOWER_AXIS, tuple(MONITORS), VIEWS))
    if wanted.install:
        if report.failed:
            raise SystemExit("not installed: a gate failed")
        install(path, report, MOD, FRAME)
        report.write(out / "cab_measures.json")
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
