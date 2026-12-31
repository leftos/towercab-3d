"""The Main Terminal's stills, among them the cameras solved on dated photos."""

import math

import numpy as np
from common import views
from common.mesh import normalised
from kiad.terminal_sizes import AXIS


def pixel(view, point):
    """Where a place of the model falls in a solved photo, in pixels from its left and its top."""
    (wide, high), yaw, pitch, roll = view["size"], *(math.radians(view[k]) for k in ("yaw", "pitch", "roll"))
    ahead = np.array([math.cos(pitch) * math.cos(yaw), math.cos(pitch) * math.sin(yaw), math.sin(pitch)])
    right = normalised(np.cross(ahead, [0, 0, 1]))
    up = np.cross(right, ahead)
    right, up = right * math.cos(roll) + up * math.sin(roll), up * math.cos(roll) - right * math.sin(roll)
    way, focal = np.asarray(point, float) - view["eye"], wide / 2 / math.tan(math.radians(view["view"]) / 2)
    return np.array([wide / 2, high / 2]) + focal * np.array([way @ right, -(way @ up)]) / (way @ ahead)


def bearing(b):
    return views.turn_of(b, AXIS)


NOON, LOW, EVENING, AFTERNOON = (bearing(180), 35), (bearing(235), 9), (bearing(285), 12), (bearing(215), 32)
WIDE, NIGHT = (1920, 1080), {"night": True, "exposure": 0}
LENS = {"exposure": -0.7}
CAB = (-61.1, -1432.9, 93.1)


def near(eye, target, light=NOON, view=60, size=(1600, 1000)):
    return {"eye": eye, "target": target, "view": view, "size": size, "light": light, **LENS}


def across_the_field(b):
    u, v, _ = views.at(b, 3000, 0, AXIS)
    return {**near((u, v + 85.9, 10), (0, 85.9, 12), view=15, size=(1920, 360)), "silhouette": True}


NORTH_WEST = views.photo((-364.13, 206.36, 12.85), -24.575, 1.331, -1.441, 2782.3, WIDE)
SOUTH_EAST = views.photo((274.94, -348.09, 7.22), 118.402, 2.624, -0.345, 2726.6, WIDE)
# Solved on the old tower and six northern fins to 1.4 px; the southern columns, which it was not given, fall within 8 px.
SOUTH_ON = views.photo((-3.26, -354.82, 1.49), 90.595, 3.564, 0.037, 4349.8, (1920, 1081))
# The same photo solved with ten near points too, to 2.6 px over 23: the one above lies about 0.6 m too low near the ground.
SOUTH_ON_NEAR = views.photo((-2.61, -338.10, 4.12), 90.707, 3.347, 0.242, 4192.0, (1920, 1081))
VIEWS = {  # brief, "Stills"
    "1_cab_60": near(CAB, (0, 85, 12), size=WIDE), "1_cab_15": near(CAB, (0, 85, 12), view=15, size=WIDE),
    "1_cab_15_low": near(CAB, (0, 85, 12), LOW, 15, WIDE), "1_cab_15_night": {**near(CAB, (0, 85, 12), view=15, size=WIDE), **NIGHT},
    "2_north_west_night": {**NORTH_WEST, **NIGHT}, "2_north_west_day": {**NORTH_WEST, "light": EVENING, **LENS},
    "3_south_east": {**SOUTH_EAST, "light": AFTERNOON, **LENS}, "4_south": {**SOUTH_ON, "light": AFTERNOON, **LENS},
    "4b_south_near": {**SOUTH_ON_NEAR, "light": AFTERNOON, **LENS},
    "5_kerb_west": near((-225, 131, 6.3), (-150, 112, 13), EVENING, 70, (1920, 1234)),
    "5_kerb_west_night": {**near((-225, 131, 6.3), (-150, 112, 13), EVENING, 70, (1920, 1234)), **NIGHT},
    "5_photo": {**views.photo((-219.4, 132.2, 7.5), -36.17, 12.42, -4.87, 1363, (1920, 1234)), "light": EVENING, **LENS},  # solved roughly: 27 px
    "6_plan": {"eye": (0, 85.9, 400), "yaw": 90, "pitch": -90, "flat": 420, "size": (1920, 800), "light": (bearing(150), 60), **LENS},
    "7_field_180": across_the_field(180), "7_field_100": across_the_field(100),
    "8_close": near((225, 15, 8), (192, 56, 9), AFTERNOON), "8_close_night": {**near((225, 15, 8), (192, 56, 9)), **NIGHT},
    "c_curb": near((-212, 100, 27), (-194, 114, 22), EVENING, 45), "c_curb_south": near((-214, 62, 21), (-194, 56, 15.5), AFTERNOON, 45),
    "c_slot_below": near((-172, 121, 6.5), (-176.76, 114.2, 21), EVENING, 50), "c_blocks": near((-150, 134, 27), (-160, 118, 23.5), EVENING, 40),
    "c_slots_south": near((150, 47, 11), (158, 57, 15), AFTERNOON, 60),
    "c_slots": near((-178, 122, 6.5), (-170, 111, 19), EVENING, 65), "c_fins": near((-150, 88, 33), (-140, 116, 22), AFTERNOON, 50),
    "c_fins_south": near((150, 30, 24), (158, 56, 16), AFTERNOON, 45), "c_lip_end": near((222, 140, 20), (194, 114, 20), (bearing(60), 25), 50),
    "c_end_east": near((235, 90, 9), (189, 86, 10), (bearing(110), 25), 75), "c_door": near((-160, 124, 7), (-170.7, 108, 7), EVENING, 60),
    "c_terrace": near((150, 28, 10), (142, 52, 7), AFTERNOON, 70), "c_corridor": near((40, 10, 22), (60, 50, 8), AFTERNOON, 60),
    "c_middle": near((6, 20, 20), (0, 52, 8), AFTERNOON, 60), "c_roads": near((-215, 165, 14), (-170, 134, 3), EVENING, 65),
    "c_canopy": near((-125, 150, 3), (-146, 136, 4), EVENING, 60), "c_column_foot": near((-176, 122, 6.4), (-176.8, 108, 8), EVENING, 60),
    "c_east_block": near((275, 40, 14), (215, 90, 4), AFTERNOON, 60), "c_top_low_sun": near((-210, 20, 45), (-60, 95, 14), LOW, 60),
}  # fmt: skip
PHOTO_CHECKS = (  # still, end, corner, its pixel in the photo, how far off it may be (brief, "Measured checks")
    ("2_north_west_night", -1, "north", (1100, 431.3), 6), ("2_north_west_night", -1, "south", (1852, 522.7), 6),
    ("2_north_west_night", 1, "north", (180, 565), 6), ("3_south_east", 1, "south", (1806, 587.75), 4),
    ("3_south_east", 1, "north", (1881.75, 554.5), 4),
)  # fmt: skip


def render(path, out, wanted, samples):
    views.clear_scene()
    views.load(path)
    land = views.ground()
    square = lambda a, b: [(-a, -b), (a, -b), (a, b), (-a, b)]
    # A stand-in for the old tower, for its place in the photos (dossier, "The Saarinen tower").
    grey, pale = (0.10, 0.11, 0.11), (0.45, 0.43, 0.38)
    beside = [views.block("shaft", square(3.7, 3.7), 35.1, pale, 7), views.block("podium", square(18.6, 18.4), 7.75, grey)]
    beside += [views.block("wing", [(-13.4, 18.4), (13.4, 18.4), (13.4, 44.3), (-13.4, 44.3)], 7.75, grey)]
    beside += [views.block(f"gallery {foot}", square(a, b), top, grey, foot) for a, b, foot, top in
               ((8.4, 12.2, 35.1, 39.1), (12.2, 8.45, 39.6, 43.65), (4.4, 4.4, 43.6, 53.0), (2.4, 2.4, 53, 59.8))]  # fmt: skip
    views.settings(samples)
    for name, view in VIEWS.items():
        if "all" in wanted or any(name.startswith(w) for w in wanted):
            for item in (land, *beside):
                item.hide_render = bool(view.get("silhouette"))
            land.location.z = min(view["eye"][2] - 1.5, 0)  # one photo was taken from lower ground
            views.still(out / f"{name}.png", view, NOON)
