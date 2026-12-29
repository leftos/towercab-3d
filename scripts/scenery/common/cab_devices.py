"""Builds the devices of a tower cab that stand in more than one of the author's rooms. For an airport's cab.py.

A device's shape is a constant here, measured on the author's files. Its places, its paints and how many triangles it may have are arguments.
Shapes are in metres in the device's own axes, right, forward and up, as somebody before it sees it.
"""

import math
from dataclasses import dataclass

import numpy as np

from common.cab_parts import (
    Parts,
    Soup,
    along,
    boxed,
    facing,
    finish,
    from_solid,
    join,
    pegs,
    plain,
    ray,
    rounded,
    tree_of,
    upright_face,
)
from common.cab_screens import BEFORE, monitor_place, picture_over, picture_place
from common.mesh import normalised, tube

IN_PICTURES = "pictures #FFFFFF"  # the look of a face whose colour is its photo's

# ================================================================ the chair (D): heights over the carpet
SEAT_TOP = 0.71  # the seat lies under this height
# Metres an edge may lie inside the curve it stands for: seat, cushion and foot ring (C).
ROUND_SEAT, ROUND_BACK, ROUND_RING = 0.0015, 0.0013, 0.0010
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
# The post ends on the star's hub, from which build_chairs takes a few faces for a part of the old one. A low collar closes the hole:
# radius and height of its foot and head (C).
COLLAR, COLLAR_SIDES = ((0.057, 0.099), (0.038, 0.109)), 16

# ================================================================ office monitor (D), about the middle of its screen: right, forward, up
OFFICE_OUTER, OFFICE_INNER, OFFICE_BEVEL = (0.181, 0.154), (0.1654, 0.1384), 0.002  # the common size: half as wide and high as frame and screen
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
NECK_UPRIGHT = -0.10  # the points of the neck under this height move with the foot when the neck is shorter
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

# ================================================================ voice panel (D)
VOICE_PANEL = ((-0.1525, -0.1025, -0.1370), (0.1465, -0.0040, 0.1330))  # the inside of a voice panel's housing about its screen: right, forward, up

# ================================================================ keyboards (D), about the middle: right, towards the person, up
TRAY, TRAY_WALL, TRAY_FLOOR = ((-0.2622, -0.1246, -0.004), (0.1417, 0.1343, 0.022)), 0.0032, 0.0033
BALL_PLATE, BALL_PLATE_WIDE = ((0.1213, 0.0), (0.1213, 0.0274), (0.0094, 0.0408), (-0.1022, 0.0408), (-0.1022, 0.0)), (-0.2544, -0.1363)
KEY_PLATE = ((0.1186, 0.0), (0.1186, 0.0170), (0.1160, 0.0228), (0.1111, 0.0260), (-0.1108, 0.0403), (-0.1123, 0.0))  # from the side
KEY_PLATE_WIDE = (-0.1309, 0.1309)
BALL, BALL_R, BALL_HIGH, BALL_RIM, BALL_SIDES, BALL_ROWS = (-0.1956, -0.0324, 0.0408), 0.0275, 0.0221, 0.0341, 12, 4  # 16 by 5 goes over the budget
BALL_KEYS = ((-0.2179, -0.0811), (-0.1945, -0.0880), (-0.1714, -0.0814))  # half as wide as the next number
BALL_KEY, BALL_KEY_TOP = 0.0056, 0.0457
WHEEL, WHEEL_R, WHEEL_WIDE = (-0.0963, 0.0300), 0.0140, 0.0066  # a dial let into the plate behind the keys: its axle, from the side
KEYS_LEFT, KEY_WIDE, KEY_GAP, KEY_HIGH, KEY_SLOPE = -0.0866, 0.01735, 0.0003, 0.0085, 0.0028
KEY_ROWS = (  # far and near edge
    (-0.0795, -0.0621),
    (-0.0620, -0.0444),
    (-0.0400, -0.0227),
    (-0.0225, -0.0048),
    (-0.0047, 0.0130),
    (0.0132, 0.0308),
    (0.0310, 0.0486),
    (0.0487, 0.0663),
    (0.0664, 0.0841),
)
WIDE_ROW, WIDE_KEYS = 2, (1.5, 1.0, 6.0, 1.5)  # the row of four, in keys
IN_PICTURES = "pictures #FFFFFF"  # the look of a face whose colour is its photo's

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

COMPUTER_KEYS_SIZE = (0.3947, 0.1200)

# ================================================================ buttons, knobs and the knob panel of the radar (D)
BUTTON_HIGH = 0.012
KNOB_SIDES, KNOB_RINGS = 10, ((0.0, 1.0), (0.010, 0.88), (0.014, 0.70))  # height in metres, part of the radius
KNOB_RINGS_SMALL = ((-0.001, 0.0070), (0.008, 0.0060))  # the one on a radar monitor, in metres
RADAR_PANEL_DEEP, RADAR_PANEL_PAINT, SLIDER_HIGH = 0.075, "#17181A", 0.010

# ================================================================ lamps (D), about the middle of the lens
LAMP_SIDES, LAMP_NECK_SIDES, LENS = 10, 6, "#8F9498"  # 12 sides go over the budget once the step between body and hood is closed
LAMP_NECK_END, LAMP_NECK_R = -0.172, 0.0135  # where the neck ends in the body
LAMP_BODY = ((-0.176, 0.0135), (-0.158, 0.0340), (-0.082, 0.0340), (-0.074, 0.0410), (0.0, 0.0410), (0.0, 0.0345))

# ================================================================ radio and strip printer (D), about the places they are given
RADIO_SIZE, RADIO_PLATE = ((-0.124, 0.0, 0.0), (0.124, 0.270, 0.079)), ((-0.104, 0.030), (0.036, 0.230))
RADIO_FRONT, RADIO_LIP = ((-0.112, 0.270, 0.008), (0.112, 0.276, 0.066)), ((-0.124, 0.262, 0.068), (0.124, 0.292, 0.079))
RADIO_WINDOW, RADIO_KEYS = ((-0.070, 0.276, 0.022), (-0.004, 0.279, 0.056)), (0.018, 0.034, 0.050, 0.066)
RADIO_KNOBS, RADIO_KNOB = ((0.092, 0.050), (0.092, 0.024), (-0.094, 0.040)), 0.009
RADIO_HANDLE, RADIO_HANDLE_OUT = (0.205, 0.020), 0.131  # where the folded handle that props its front up is joined, and how far out
PRINTER_BOXES = (  # two corners, and the paint or its name in DevicePaints; None is the height of the desk
    ((-0.093, -0.241, 0.497), (0.093, 0.0, 0.611), "dark"),
    ((-0.090, -0.238, 0.411), (0.090, -0.006, 0.4985), "dark"),
    ((-0.076, -0.222, None), (0.076, -0.020, 0.412), "black"),
    ((0.012, -0.465, None), (0.065, -0.275, 0.413), "black"),
    ((-0.078, 0.0, 0.530), (0.050, 0.004, 0.602), RADAR_PANEL_PAINT),
    ((0.020, 0.004, 0.574), (0.032, 0.009, 0.584), "#2F4F86"),
    ((-0.060, -0.006, 0.506), (0.060, 0.002, 0.520), RADAR_PANEL_PAINT),
)
PRINTER_WINDOW = ((-0.034, 0.004, 0.561), (0.060, 0.024))


@dataclass(frozen=True)
class DevicePaints:
    """The paints (hex) that the devices share with the room."""

    console: str  # dark housings, arms and blocks
    housing: str  # pale housings
    white: str
    dark: str
    black: str
    metal: str
    screen: str  # the dark panel behind a picture
    orange: str  # the emergency radio


@dataclass(frozen=True)
class Chair:
    """The chair of the cut of which the others are copies."""

    member: int  # its number among the chairs of the cut
    middle: tuple  # X and Y of the middle of its foot ring
    faces: float  # the bearing its sitter faces
    cushion: str  # paint of the back's cushion
    post: str  # paint of the post
    most: int  # triangles it is cut to; seat and back count with the number they had before they were rounded


@dataclass(frozen=True)
class OfficeShape:
    """The size of an office monitor, in metres. OFFICE_OUTER and OFFICE_INNER are the common one."""

    outer: tuple  # half as wide and half as high as the frame
    inner: tuple  # the same of the screen in it
    neck: float  # how far under the middle of the screen the foot ends


@dataclass(frozen=True)
class KeyPicture:
    """Where the block of radar keys lies in its picture, in pixels."""

    left: float  # the left end of the keys
    wide: float  # one key
    size: tuple  # the picture, wide and high
    rows: tuple  # top and foot of each row, from the far one


@dataclass(frozen=True)
class RadarKeyboards:
    """The keyboards of the radar in a cab."""

    places: tuple  # for each the middle of the key plate's foot, and its bearing
    picture: KeyPicture  # where the keys lie in the picture named radar keys
    ball_right: bool  # whether the ball stands to the right of the keys, or to their left


@dataclass(frozen=True)
class Front:
    """The front of a panel."""

    picture: str  # the name of its picture in the sheet
    size: tuple  # metres wide and high
    buttons: tuple  # its photo's size in pixels, then left, top, right and bottom of each button there
    knobs: tuple  # pixels of the middle of each knob there, and its radius in metres
    slider: tuple | None  # left, top, right and bottom there of the slider that build_radar_panel adds


@dataclass(frozen=True)
class Microwave:
    """A microwave as it looks to its bearing: right, forward and up of the tower's axis."""

    bearing: float
    body: tuple  # two corners
    faces: tuple  # left, foot, right, head, how far forward, paint
    kept: float  # of the author's only the metal that reaches farther forward than this stays, handle and knob
    feet: float  # their open feet end so far forward, inside the body


# ================================================================ the chair
def build_chairs(frame, cut, master, places):
    """One chair of the group named chairs, placed wherever one stands: X, Y, its turn anticlockwise from the master, and its floor.

    The floor is in metres over the carpet, on which the master stands. chair_collars takes the same places.
    Seat and back are never cut; the seat, the back's cushion and the foot ring are rounded, the post is new.
    """
    corners, looks = cut.part("chairs", master.member, whole=True)
    seat = corners[..., 2].max(1) < SEAT_TOP
    cushion = ~seat & np.array([master.cushion in x for x in looks])
    soft = [finish(*rounded(corners[m], looks[m], fine)) for m, fine in ((seat, ROUND_SEAT), (cushion, ROUND_BACK))]
    shell = finish(corners[~seat & ~cushion], looks[~seat & ~cushion])
    rest, rest_looks = cut.part("chairs", master.member, whole=False)
    from_post = rest - [*master.middle, 0]
    post = (np.hypot(from_post[..., 0], from_post[..., 1]).max(1) < POST_R) & np.char.endswith(rest_looks, master.post)
    post &= (rest[..., 2].min(1) > POST_Z[0]) & (rest[..., 2].max(1) < POST_Z[1])
    below = finish(rest[~post], rest_looks[~post], master.most - len(corners))
    metal = below.material == "cab_metal"
    ring = finish(*rounded(below.corners[metal], below.looks()[metal], ROUND_RING, 1))
    made = join([*soft, shell, inside_of(frame, shell, soft, master.faces), ring, below.only(~metal), chair_post(rest[post], master.post)])
    print("CHAIR seat, cushion, shell, foot ring, all:", *map(len, (*soft, shell, ring, made)))
    made = join([made, *pegs(made)])
    return join([made.turned(turned, master.middle, (x, y, floor)) for x, y, turned, floor in places])


def chair_collars(places, paint):
    """The collar round the foot of each chair's post. places are those of build_chairs."""
    made = Parts()
    for x, y, _, floor in places:
        turns = 2 * np.pi * np.arange(COLLAR_SIDES) / COLLAR_SIDES
        made.loft([[(x + r * math.cos(t), y + r * math.sin(t), z + floor) for t in turns] for r, z in COLLAR], plain(paint), (False, False))
    return made.soup()


def chair_post(old, paint):
    """A round post of two sleeves about the axis of the author's, which has eight sides."""
    x, y = np.unique(old.reshape(-1, 3).round(4), axis=0)[:, :2].mean(0)
    turns = 2 * np.pi * np.arange(POST_SIDES) / POST_SIDES
    made = Parts()
    made.loft([[(x + r * math.cos(t), y + r * math.sin(t), z) for t in turns] for z, r in POST], plain(paint), (False, False))
    return made.soup()


def inside_of(frame, shell, before, faces):
    """The inner side of the back's shell where it shows past the cushion: the cut dropped it as the back of its paint, and one saw through it.

    faces is the bearing the chair's sitter looks to.
    """
    tree = tree_of(join(before).corners)
    ways = [ray(frame, faces + side, up) for side in (-50, -25, 0, 25, 50) for up in (0, 20, 40)]
    away = np.cross(shell.corners[:, 1] - shell.corners[:, 0], shell.corners[:, 2] - shell.corners[:, 0]) @ ray(frame, faces, 0) < 0
    middle = shell.corners.mean(1, keepdims=True)
    spots = np.concatenate([middle, 0.9 * shell.corners + 0.1 * middle], axis=1)
    shows = [a and any(tree.ray_cast(s, w, 1.0)[0] is None for s in four for w in ways) for a, four in zip(away, spots, strict=True)]
    seen = shell.only(np.array(shows))
    order = [0, 2, 1]
    return Soup(seen.corners[:, order], -seen.normals[:, order], seen.material, seen.paint)


# ================================================================ what stands on the desk
def lowered(corners, table):
    """Triangles with those of the devices that hung close over something let down onto it.

    table holds for each such device two corners of the box it lies in, and how far it goes down.
    """
    corners = corners.copy()
    for low, high, drop in table:
        corners[boxed(corners, low, high), :, 2] -= drop
    return corners


def foot_of(frame, place, foot, desk, paint):
    """The block a device stands on, from the height of the desk to a point inside it: the author's hang in the air.

    foot holds how far forward and up of the device's middle that point lies, and half the block's width and depth.
    """
    into, half = foot
    x, y, top = place.world([0, *into])
    bearing = frame.axis - math.degrees(math.atan2(place.ways[1][1], place.ways[1][0]))
    return block_under(frame, ((x, y), half, (desk, top)), bearing, paint)


def block_under(frame, block, bearing, paint):
    """An upright block that looks to a bearing. block holds its middle, half its width and depth, and the heights of its foot and head."""
    made = Parts()
    middle, (wide, deep), (low, high) = block
    made.box((-wide, -deep, low), (wide, deep, high), plain(paint), ends=(False, True))
    return made.soup().placed(facing(frame, (*middle, 0.0), bearing))


# ================================================================ screens
def framed(made, shape, screen):
    """The frame of a screen with a bevelled front, its sides, and the dark panel that lies back in it, in the paint screen.

    shape holds its outer and its inner edge (left, foot, right, head), its depths (back, front, panel) and its bevel.
    """
    outer, inner, (back, front, panel), bevel = shape
    look = plain(made.paint)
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
    made.face(deep, plain(screen), (0, 1, 0))


def radar_monitor(paints):
    """A deep radar monitor, closed behind, with the box and the two fans on its back."""
    made = Parts(paints.console)
    framed(made, (RADAR_OUTER, RADAR_INNER, RADAR_DEPTHS, RADAR_BEVEL), paints.screen)
    (x0, z0, x1, z1), y = RADAR_OUTER, RADAR_DEPTHS[0]
    made.face([(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)], plain(paints.dark), (0, -1, 0))
    for low, high in (RADAR_UNIT, *RADAR_FANS):
        made.box(low, high, plain(paints.dark))
    heights, high, wide = RADAR_SLITS
    for z in heights:
        made.face([(x, y - 0.0006, z + h) for x, h in ((-wide, 0), (wide, 0), (wide, high), (-wide, high))], plain(RADAR_PANEL_PAINT), (0, -1, 0))
    x, z = RADAR_KNOB
    made.lathe((x, RADAR_DEPTHS[1], z), KNOB_RINGS_SMALL, KNOB_SIDES, plain(paints.black))
    return made.soup()


def build_office_monitors(frame, monitors, on_an_arm, shape, paints):
    """The flat office monitors: a frame, a hump with four slopes, dark strips for their slits, and a foot or an arm.

    monitors is the part of the table of monitor_place that holds them, on_an_arm the names of those that stand on no foot. shape is the
    OfficeShape of all of them.
    """
    body = Parts(paints.housing)
    (x, z), (u, v), (back, _, _) = shape.outer, HUMP, OFFICE_DEPTHS
    framed(body, ((-x, -z, x, z), (-shape.inner[0], -shape.inner[1], *shape.inner), OFFICE_DEPTHS, OFFICE_BEVEL), paints.screen)
    ring = lambda wide, high, y: [(-wide, y, -high), (wide, y, -high), (wide, y, high), (-wide, y, high)]
    body.loft([ring(x, z, back), ring(u, v, HUMP_BACK)], plain(body.paint), (False, True))
    slope = lambda across: back + (HUMP_BACK - back) * (x - across) / (x - u) - 0.0006
    near, far = VENT_ACROSS
    for side in (-1, 1):
        for level in VENTS:
            strip = [(side * a, slope(a), level + h) for a, h in ((near, 0), (far, 0), (far, VENT_HIGH), (near, VENT_HIGH))]
            body.face(strip, plain(RADAR_PANEL_PAINT), (0, -1, 0))
    body, foot, arm = body.soup(), office_foot(shape.neck).soup(), office_arm(paints.console).soup()
    return join([join([body, arm if name in on_an_arm else foot]).placed(monitor_place(frame, monitors, name)) for name in monitors])


def office_foot(neck):
    """The foot and its neck, whose upright part is as long as it takes for the foot to end so far under the middle of the screen."""
    made, look = Parts(), plain("#A5A6A8")
    up = -FOOT_Z[0] - neck
    side = [(y, z + up if z < NECK_UPRIGHT else z) for y, z in NECK]
    made.box(*NECK_MOUNT, look)
    made.prism(side, lambda p, x: (x, p[0], p[1]), (-NECK_WIDE, NECK_WIDE), look)
    made.prism(FOOT, lambda p, z: (p[0], p[1], z), [z + up for z in FOOT_Z], look)
    return made


def office_arm(paint):
    """The arm that holds the monitor on its pole, which stands on the desk."""
    made, look = Parts(), plain(paint)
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


def voice_core(paint):
    """The dark inside of a voice panel, seen through its slits, and its back in a paint."""
    low, high = VOICE_PANEL
    made = Parts()
    made.box(low, high, plain(RADAR_PANEL_PAINT))
    x0, x1, z0, z1, y = low[0] - 0.001, high[0] + 0.001, low[2] - 0.001, high[2] + 0.001, low[1] - 0.0002
    made.face([(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)], plain(paint), (0, -1, 0))
    return made.soup()


def small_screen(frame, row, table, sheets, paint):
    """One of the screens that share a material, before the dark one the author's device has.

    row holds its place in the sheet, its middle, wide and high, and where it looks to; table is that of lowered.
    """
    kind, middle, size, looking = row
    middle = lowered(np.array([[middle] * 3], float), table)[0, 0]
    return upright_face(size, BEFORE, f"screens {paint}", picture_over(sheets, kind, size)).placed(facing(frame, middle, *looking))


# ================================================================ keyboards
def key(made, low, high, top, looks):
    """One key: five faces. low and high are its plan at the foot (right, forward), top its foot's height as a function of forward."""
    (x0, y0), (x1, y1) = low, high
    look, uv, rise, slope = looks
    foot = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    head = [(x0 + slope, y0 + slope), (x1 - slope, y0 + slope), (x1 - slope, y1 - slope), (x0 + slope, y1 - slope)]
    made.loft([[(x, y, top(y) - 0.001) for x, y in foot], [(x, y, top(y) + rise) for x, y in head]], look, (False, True), uv)


def radar_keys(made, sheets, picture):
    """Eighty-four keys whose picture is laid on them from above, so that their sides show its keys' edges. picture is a KeyPicture."""
    place, left, wide, (across, down) = picture_place(sheets, "radar keys"), picture.left, picture.wide, picture.size
    slope = (KEY_PLATE[4][1] - KEY_PLATE[3][1]) / (KEY_PLATE[3][0] - KEY_PLATE[4][0])
    top = lambda y: KEY_PLATE[3][1] + (KEY_PLATE[3][0] - y) * slope
    for r, ((far, near), (photo_top, photo_foot)) in enumerate(zip(KEY_ROWS, picture.rows, strict=True)):
        photo = lambda p, far=far, near=near, high=photo_top, low=photo_foot: place(
            (left + (p[0] - KEYS_LEFT) / KEY_WIDE * wide) / across, 1 - (high + (p[1] - far) / (near - far) * (low - high)) / down
        )
        x = KEYS_LEFT
        for units in WIDE_KEYS if r == WIDE_ROW else (1.0,) * 10:
            looks = (IN_PICTURES, photo, KEY_HIGH, KEY_SLOPE)
            key(made, (x + KEY_GAP, far + KEY_GAP), (x + units * KEY_WIDE - KEY_GAP, near - KEY_GAP), top, looks)
            x += units * KEY_WIDE


def build_radar_keyboards(frame, keyboards, sheets, paints):
    """One tray with a ball, a dial and a block of keys, placed wherever one stands. keyboards is a RadarKeyboards.

    With the ball on the right all but the key plate and its keys is mirrored about the middle of that plate.
    """
    made, look, pale = Parts(), plain(paints.metal), plain(paints.housing)
    side = -1 if keyboards.ball_right else 1
    (x0, y0, z0), (x1, y1, z1) = TRAY
    x0, x1 = sorted((side * x0, side * x1))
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
    for outline, wide in ((BALL_PLATE, [side * x for x in BALL_PLATE_WIDE]), (KEY_PLATE, KEY_PLATE_WIDE)):
        made.prism(outline, lambda p, x: (x, p[0], p[1]), wide, pale)
    ball_and_dial(made, side, paints.black)
    radar_keys(made, sheets, keyboards.picture)
    soup = made.soup()
    return join([soup.placed(facing(frame, *row)) for row in keyboards.places])


def ball_and_dial(made, side, paint):
    """The ball with its keys, and the dial. side is 1 for a ball to the left of the keys, as BALL has it, and -1 for one to their right."""
    x, y, z = side * BALL[0], *BALL[1:]
    circle = lambda r, h: [(x + r * math.cos(t), y + r * math.sin(t), z + h) for t in 2 * np.pi * np.arange(BALL_SIDES) / BALL_SIDES]
    made.loft([circle(BALL_RIM, 0.0), circle(BALL_R + 0.001, 0.0025)], plain(paint), (False, False))
    angles = [math.pi / 2 * k / BALL_ROWS for k in range(BALL_ROWS)]
    made.loft([circle(BALL_R * math.cos(a), BALL_HIGH * math.sin(a)) for a in angles], plain("#2F3133"), (False, True))
    for u, v in ((side * u, v) for u, v in BALL_KEYS):
        made.box((u - BALL_KEY, v - BALL_KEY, z - 0.001), (u + BALL_KEY, v + BALL_KEY, BALL_KEY_TOP), plain(paint), ends=(False, True))
    (v, h), turns = WHEEL, np.radians((20, 65, 115, 160))
    arc = [(v + WHEEL_R * math.cos(t), h + WHEEL_R * math.sin(t)) for t in turns]
    made.prism(arc, lambda p, u: (u, p[0], p[1]), (-WHEEL_WIDE * 2, WHEEL_WIDE * 2), plain(paint))


def build_flight_keyboard(frame, stands, paint):
    """A flat keyboard of plain keys in a paint. stands holds the middle of its foot and its bearing."""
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
                key(made, low, high, top, (plain(paint), None, FLIGHT_HIGH, FLIGHT_SLOPE))
            x += wide
    return made.soup().placed(facing(frame, *stands))


def build_keyboards_and_mice(frame, cut, places, sheets, most):
    """The author's computer keyboards and mice, with a face for the picture over each keyboard's dark top.

    places holds the middle of each top, and where it looks to; most is how many triangles all may have.
    """
    tops = [upright_face(COMPUTER_KEYS_SIZE, BEFORE / 2, IN_PICTURES, picture_over(sheets, "computer keys", COMPUTER_KEYS_SIZE)) for _ in places]
    tops = [top.placed(facing(frame, middle, *looking)) for top, (middle, looking) in zip(tops, places, strict=True)]
    return join([finish(*cut.part("keyboards and mice"), most - 2 * len(tops)), *tops])


# ================================================================ panels, radio, printer, lamps, microwave
def panel(front, foot, sheets, paint):
    """A flat plate with its picture, a box for every button and a round knob in a paint for every knob, about the middle of its face.

    foot is how far forward its back lies. With it come the functions that turn pixels of its photo into metres to the right and up.
    """
    size, ((wide, high), *buttons) = front.size, front.buttons
    made, uv = Parts(), picture_over(sheets, front.picture, size)
    right, up = lambda x: (x / wide - 0.5) * size[0], lambda y: (0.5 - y / high) * size[1]
    block = lambda box, y0, y1, look: made.loft([[(x, y, z) for x, z in box] for y in (y0, y1)], look, (False, True), uv)
    corners = lambda x0, z0, x1, z1: ((x0, z0), (x1, z0), (x1, z1), (x0, z1))
    block(corners(-size[0] / 2, -size[1] / 2, size[0] / 2, size[1] / 2), foot, 0.0, IN_PICTURES)
    for x0, y0, x1, y1 in buttons:
        block(corners(right(x0), up(y1), right(x1), up(y0)), -0.001, BUTTON_HIGH, IN_PICTURES)
    for x, y, r in front.knobs:
        made.lathe((right(x), -0.001, up(y)), [(s, r * part) for s, part in KNOB_RINGS], KNOB_SIDES, plain(paint))
    return made, right, up


def build_radar_panel(frame, stands, front, sheets, paints):
    """The knob panel of the radar, with the box behind it. stands holds its middle and where it looks to."""
    middle, looking = stands
    made, right, up = panel(front, -RADAR_PANEL_DEEP, sheets, paints.black)
    x, z = front.size[0] / 2, front.size[1] / 2
    made.face(
        [(-x, -RADAR_PANEL_DEEP, -z), (x, -RADAR_PANEL_DEEP, -z), (x, -RADAR_PANEL_DEEP, z), (-x, -RADAR_PANEL_DEEP, z)],
        plain(paints.dark),
        (0, -1, 0),
    )
    if front.slider:
        x0, y0, x1, y1 = front.slider
        made.box((right(x0), -0.001, up(y1)), (right(x1), SLIDER_HIGH, up(y0)), plain(paints.black))
    return made.soup().placed(facing(frame, middle, *looking))


def build_radio(frame, stands, desk, paints):
    """The orange emergency radio: its box leans on the folded handle, a pale plate on top.

    stands holds the foot of its back edge and where it looks to, desk is the height the handle stands on.
    """
    made = Parts()
    made.box(*RADIO_SIZE, plain(paints.orange))
    top = RADIO_SIZE[1][2] + 0.0008
    (x0, y0), (x1, y1) = RADIO_PLATE
    made.face([(x0, y0, top), (x1, y0, top), (x1, y1, top), (x0, y1, top)], plain("#B9BFC2"), (0, 0, 1))
    for (low, high), paint in ((RADIO_FRONT, paints.black), (RADIO_LIP, paints.orange), (RADIO_WINDOW, "#3A3F42")):
        made.box(low, high, plain(paint))
    y = RADIO_FRONT[1][1]
    for x in RADIO_KEYS:
        for z in (0.020, 0.036):
            made.box((x - 0.006, y - 0.001, z - 0.005), (x + 0.006, y + 0.002, z + 0.005), plain("#8F9498"), ends=(True, True))
    for x, z in RADIO_KNOBS:
        made.lathe((x, y - 0.001, z), [(s, RADIO_KNOB * part) for s, part in KNOB_RINGS], KNOB_SIDES, plain(paints.black))
    place = facing(frame, stands[0], *stands[1])
    (y, z), out = RADIO_HANDLE, RADIO_HANDLE_OUT
    joints = [place.world((side * out, y, z)) for side in (-1, 1)]
    feet = [np.array([*(j + 0.045 * ray(frame, stands[1][0], 0))[:2], desk + 0.007]) for j in joints]
    bar = tube("handle", [joints[0], feet[0], feet[1], joints[1]], 0.006, "cab_metal", 6, across=ray(frame, stands[1][0], 0))
    return join([made.soup().placed(place), from_solid(bar, "cab_metal", paints.metal)])


def build_printer(frame, stands, desk, sheets, paints):
    """The strip printer's box with a dark front and a green window. Its chute and the holder behind it are the author's.

    stands holds the middle of its front, from whose height the box is measured, and its bearing; desk is the height it stands on.
    """
    made, foot = Parts(), desk - stands[0][2]
    for low, high, paint in PRINTER_BOXES:
        made.box((*low[:2], foot if low[2] is None else low[2]), high, plain(getattr(paints, paint, paint)))
    place = facing(frame, *stands)
    middle, size = PRINTER_WINDOW
    window = upright_face(size, BEFORE, f"screens {paints.white}", picture_over(sheets, "printer", size))
    return join([made.soup().placed(place), window.placed(facing(frame, place.world(middle), stands[1]))])


def build_lamps(lamps, neck, paint):
    """One spotlight, placed on the rails wherever one hangs: a neck that ends in its rail, a body of two steps, a rim and a dark lens.

    lamps holds for each the middle of the lens and the way it looks, six numbers in a row. neck is how far behind the
    lens the neck ends, in metres.
    """
    made, look = Parts(), plain(paint)
    made.lathe((0, 0, 0), ((-neck, LAMP_NECK_R), (LAMP_NECK_END, LAMP_NECK_R)), LAMP_NECK_SIDES, look, (False, False))
    made.lathe((0, 0, 0), LAMP_BODY, LAMP_SIDES, look, (False, False))
    turns = 2 * np.pi * (np.arange(LAMP_SIDES) + 0.5) / LAMP_SIDES
    r = LAMP_BODY[-1][1]
    made.face([(r * math.cos(t), 0.0, r * math.sin(t)) for t in turns], plain(LENS), (0, 1, 0))
    soup = made.soup()
    return join([soup.placed(along(row[:3], row[3:])) for row in lamps])


def build_microwave(frame, cut, shape, metal):
    """The author's handle and knob on a box with sharp edges: his are rounded by a millimetre, which draws as dashes from the eye."""
    place = facing(frame, (0, 0, 0), shape.bearing)
    corners, looks = cut.part("microwave")
    own = place.own(corners)
    kept = np.char.startswith(looks, "cab_metal") & (own[..., 1].max(1) > shape.kept)
    own = own[kept]
    own[..., 1] = np.where(own[..., 1] < shape.kept, shape.feet, own[..., 1])
    made = Parts()
    made.box(*shape.body, f"cab_metal {metal}")
    for x0, z0, x1, z1, y, paint in shape.faces:
        made.face([(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)], plain(paint), (0, 1, 0))
    return join([finish(place.world(own), looks[kept]), made.soup().placed(place)])
