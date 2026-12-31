"""KSTS terminal: two dark gabled halls at right angles on white flat roofs, a gate canopy on the airfield, a glass pavilion on the road.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    scripts/scenery/blender-job.ps1 scripts/scenery/ksts/terminal.py --out .tmp/scenery/ksts-terminal

    --out DIR              where the GLB, terminal_measures.json and any stills go
    --install              also copy the GLB into the mod folder and put its entry in manifest.json
    --views a,b            also render these stills, or "all"
    --no-build             measure and render the GLB already in --out
    --draft                end well though a measure fails, so that a builder sends the files back
    --break slope | rod    build it wrong on purpose, to see a gate fail

How it is put together: all flat roofs with their rims, steps, plant and outer walls are one closed shape, made of fields seen
from above with upright steps between them, so that no roof runs on hidden behind a wall. Halls, skylight, canopies, pavilion,
landing and shelter are closed shapes of their own. A Shell takes flat faces and gives every edge the corners that lie on it.

Images: a tile of roof seams, colour and relief, a relief tile of ribs, and one sheet with a drawing for each kind of window, slat and
joint, whose second image is the light at night. Everything else is one colour and vertex colour.

Axes: metres, Z up. Every size is given in the tower's own frame: u along bearing 67.6 (toward the road), v along 337.6, zero on
the tower's axis, height 0 at 35.15 m elevation. place() moves it to the model's origin at u -26, v 36.

Sources: "brief" is docs/modelling/briefs/ksts-terminal.md. L is lidar, M a photo with a solved camera, D measured for the
brief, S chosen because no source shows it.
"""

import argparse
import math
import sys
from itertools import count, pairwise, product
from pathlib import Path

import numpy as np
from mathutils.geometry import delaunay_2d_cdt

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, measure, textures, views
from common.mesh import Solid, chain, ground_shade, inside, normalised, to_object
from common.textures import rgb, to_srgb

# ---------------------------------------------------------------- where it stands
AXIS = 67.6  # bearing of +u
ORIGIN = np.array([-26.0, 36.0, 0.0])
ENTRY = {
    "id": "terminal",
    "modelFile": "terminal.glb",
    "scale": 1,
    "position": {"lat": 38.5101005, "lon": -122.8059169, "height": 0, "rotation": AXIS},
    "replaces": ["way/28612111"],
}
VERSION = "1.1.0"


def place(u, v, h):
    """A point of the tower's frame in the model's own axes."""
    return np.array([u, v, h], float) - ORIGIN


# ---------------------------------------------------------------- halls (L)
SKIRT = -5.0
EDGE, EDGE_DARK, SOFFIT_RISE = 0.36, 0.08, 0.10  # M
# ridge: height and middle line; slope; roof and walls along the ridge (a) and across it (b)
SOUTH = {
    "ridge": 9.37, "middle": 19.05, "slope": 0.327, "a": (-66.9, -23.45), "b": (10.55, 27.6), "wall_a": (-66.6, -23.7), "wall_b": (10.8, 27.35),
}  # fmt: skip
NORTH = {
    "ridge": 10.43, "middle": -49.72, "slope": 0.321, "a": (31.2, 59.2), "b": (-60.75, -38.7), "wall_a": (31.45, 58.95), "wall_b": (-60.4, -39.05),
}  # fmt: skip
CAP = 0.2  # half the south hall's ridge cap
SKYLIGHT_U, SKYLIGHT_V, KERB_TOP, SKYLIGHT_TOP, PANES = (-50.8, -48.6), (31.6, 58.9), 10.35, 10.82, 12
LOUVRE_U, LOUVRE_FOOT = (-50.0, -48.3), 5.56  # M: the louvred window in the tower-side gable, up to the roof's edge
LOUVRE_PANE = (1.7, 4.61)

# south hall's gables (M)
BAY, UPPER_GLASS = (15.65, 22.07), (17.6, 20.2)
UPPER_BARS, UPPER_CROSS, UPPER_FOOT = (17.6, 17.95, 18.9, 19.88, 20.2), 4.85, 3.80
LOWER_BARS, LOWER_CROSS, BAND = (15.65, 16.62, 17.6, 17.93, 18.87, 19.87, 20.18, 21.14, 22.07), 3.10, (3.42, 3.80)
SLAT_FOOT, GABLE_JOINT = 3.65, (3.80, 3.84)
# south hall's long walls (M)
ROW_U, ROW_H, ROW_POST, ROW_WINDOWS = (-65.5, -23.9), (5.40, 6.20), 0.20, 7
HUNG_U, HUNG_V, HUNG_H = (-65.8, -23.3), 8.85, (3.50, 3.75)
ROD_U = [-63.9 + 2.98 * n for n in range(14)]
ROD, ROD_TONE = ((10.8, 5.20), (8.95, 3.75)), 0.30  # v and height at the wall and in the canopy; M: dark lines before a pale wall
DARK_STRIP, DOORS, ROLLER = (2.70, 3.40), (-64.8, -58.7, -52.4), (-57.5, -55.6, 2.8)
# north hall's long walls (M west; S east)
BAY_V, BAY_WIDE, BAY_POST, BAY_H, EAST_FOOT = 31.75, 2.25, 0.15, (5.65, 6.64), 5.15
DARK_BAYS = (7, 8)  # S: which two of the twelve stay dark at night

# ---------------------------------------------------------------- low roofs (L)
DECK, RIM, RIM_TONE = 0.6, 5.65, 0.80  # a rim's width, its height at the outer face, and the shade of its top
RIM_FALL = 0.10  # inward over the rim's width, 9.5 degrees: more than a camera 40 m up and 300 m off looks down on it, so no top breaks into dashes
# Behind a rim a deck falls by 0.13 m over 2.4 m, 3.1 degrees: more than a camera 40 m up and 1 km off looks down on it. Its hidden edge
# is then turned away and draws no dashes through the wall. The lidar has the decks about 0.1 m higher along the rims, too.
FALL, FALL_LONG = 0.13, 2.4
FRONT, NORTH_FACE, TICKET_WEST, WING_WEST = -67.0, 63.65, -23.45, -1.4
LANE, MAIN, TICKET, UPSTAND = 5.03, 5.17, 5.12, 6.42  # the two decks at their rims
LANE_BENDS = (-64.4, -62.0, -52.0)  # where the lane begins, its lowest place, and where it is level again
INTO_HALL = 27.3  # the lane ends 0.05 m inside the south hall's wall
SLOPE_V, SLOPE_H = (30.1, 50.3), (5.53, 3.87)
WING_RIDGE, WING_RIM, WALL_U, EAVE_U = 4.75, 4.10, 13.4, 14.15
PLANT = (  # u, v, top
    ((-33.8, -24.1), (40.5, 43.4), 8.25), ((-33.8, -24.1), (50.6, 53.4), 8.25), ((-21.5, -20.5), (38.8, 40.0), 6.05),
    ((-20.5, -18.8), (43.5, 44.8), 5.95),
    ((-22.0, -20.8), (53.0, 54.0), 6.55),
    ((-21.8, -20.8), (57.5, 59.0), 6.8), ((2.5, 4.6), (13.0, 17.5), 5.7), ((4.6, 6.8), (13.0, 15.3), 5.9),
    ((6.2, 8.2), (22.0, 27.2), 5.15), ((11.0, 12.2), (19.8, 20.8), 5.45), ((10.0, 12.8), (22.2, 23.5), 4.95),
    ((11.0, 13.45), (24.5, 27.0), 5.2), ((0.2, 4.8), (40.8, 42.5), 5.25), ((1.0, 2.8), (43.2, 45.8), 5.4),
    ((5.5, 7.2), (45.8, 48.2), 5.4),
)  # fmt: skip
KERBS = (((0.0, 6.2), (23.0, 23.9), 4.33), ((4.05, 4.75), (23.9, 40.5), 4.36))

# ---------------------------------------------------------------- airfield front (M, but for the canopy: L)
LAP_FOOT, LAP_JOINTS = 3.86, [58.5 - 4.5 * n for n in range(7)]
CANOPY_U, CANOPY_V, CANOPY_H, CANOPY_THICK = (-71.5, -66.97), (26.3, 63.55), (3.52, 3.88), 0.12
POST_U, POSTS = -71.0, (26.9, 31.9, 36.35, 40.75, 45.15, 49.6, 54.1, 58.55, 63.0)
LOW_WALL_U, LOW_WALL_V, LOW_WALL_TOP, SCREEN_U = (-71.3, -71.05), (26.9, 63.5), 1.13, -71.15
SCREENS = ((61.0, 62.6), (58.8, 60.5), (56.6, 58.3), (54.4, 56.1), (34.3, 35.9), (32.3, 33.9))
CLOSED_BAY = (36.5, 40.6)  # F
BACK_GLASS, BACK_PANES, SLIDING = (40.75, 54.1, 0.3, 3.14), 7, (27.8, 31.1, 0.3, 2.83)
LINK_U, LINK_V, LINK_TOP = (-71.5, -66.5), (63.7, 71.4), 3.10

# ---------------------------------------------------------------- pavilion and road side (M, D)
PAVILION_U, PAVILION_V, PAVILION_H = (12.7, 19.15), (27.05, 41.5), (4.94, 5.60)
PAVILION_EDGE, PAVILION_DARK = 0.41, 0.14
BODY_U, BODY_V, DOOR_WEST = (13.2, 18.37), (27.9, 40.65), 14.7
FRONT_GLASS = (28.0, 40.55, 0.37, 5.13)
FRONT_POSTS = (28.05, 28.4, 29.3, 29.55, 30.65, 31.75, 32.0, 33.1, 34.1, 34.4, 35.5, 36.55, 36.9, 38.0, 39.05, 39.35, 40.2, 40.5)
SIDE_POSTS = (14.75, 15.5, 16.45, 17.35, 18.31)
LAMP_U, LAMPS, LAMP_RADIUS = 18.8, (29.3, 31.05, 33.4, 35.7, 38.2, 40.0), 0.125
DOOR_CANOPY_U, DOOR_CANOPY_V, DOOR_CANOPY_H = (14.7, 18.16), (40.6, 43.1), (3.10, 3.33)
DOOR_POSTS, DOOR_LAMPS = ((18.0, 42.5), (14.84, 42.52)), ((15.6, 41.8), (17.2, 41.8))
MIRROR = 2 * 34.275  # v of a part on the tower side is MIRROR - v
LANDING_U, LANDING_V, LANDING_TOP = (13.4008, 18.5), (25.3, 43.2), 0.35
RAMP_U, RAMP_ENDS = (14.6, 17.8), (19.2, 51.5)
TOUCH = 0.0008  # shapes that stand against each other stay this far apart, so that each is measured as its own
FRAME_U, FRAME_V, WING_BAYS, WING_GLASS = 13.6, (42.85, 51.46), ((44.1, 46.5), (46.6, 48.95), (49.05, 51.36)), (0.55, 3.60)
WING_DOOR, DOOR_STEP, BEAMS = (42.95, 43.95, 2.75), 44.05, (44.2, 46.6, 49.0, 51.45)
SHELTER_POST = 0.10  # two of them stand in the wall, 0.025 m behind both its faces
SHELTER_POSTS = ((17.975, 12.4), (17.975, 18.4), (15.15, 12.4), (15.15, 18.725))

# ---------------------------------------------------------------- colours (brief; roof_dark, wall_plain and slat_brown set after the app's stills)
MATERIALS = {  # colour, roughness, reflection
    "roof_dark": ("#848584", 0.90, 1), "roof_white": ("#DDDBD7", 0.90, 1), "wall_ribbed": ("#A79F8E", 0.75, 1), "wall_plain": ("#B3AB9C", 0.80, 1),
    "concrete": ("#CFC7B5", 0.88, 1), "slat_brown": ("#7D5F52", 0.75, 0.5), "hall_glass": ("#14191C", 0.12, 2), "green_glass": ("#1E3034", 0.12, 2),
    "skylight": ("#8FA8A0", 0.35, 2), "canopy_metal": ("#B0AEA8", 0.88, 1), "pale": ("#BFBBB1", 0.85, 1), "dark_gap": ("#3A3C3E", 0.90, 1),
}  # fmt: skip
GLASS_HEAD, BARS, GAP_TONE, SKYLIGHT_BARS = "#2A3338", "#B9BDBF", "#3A3C3E", "#C3C5C6"
WING_TONE, OLD_ROOF, UNDER, JOINT = 0.80, 0.96, 0.80, 0.88  # shades: wing and shelter; older roofs; undersides; joints
WARM, NEUTRAL = np.array([1.0, 0.70, 0.40]), np.array([1.0, 0.84, 0.64])
PAVILION_LIGHT, SKYLIGHT_LIGHT = 0.70 * np.array([0.66, 0.70, 0.52]), np.array([0.072, 0.068, 0.062])
SEAM_TILE, SEAMS, SEAM_WIDE, SEAM_SLOPE = 3.28, 8, 0.05, 0.5
SEAM_LINE, SEAM_DARK = 0.06, 0.40  # the dark line along a seam: its width, and its light beside the sheet's
RIBS, RIB_SLOPE = 16, 0.28
GABLE_TILE, LAP_TILE, CANOPY_TILE = RIBS * 0.138, RIBS * 0.245, RIBS * 0.20
TILE, SHEET, GUTTER = 512, 1024, 6  # pixels; a drawing goes on for the gutter past its own area on every side
NO_IMAGE = ("roof_white", "concrete", "pale", "dark_gap")
DARK_AT_NIGHT = ("roof_dark", "roof_white", "wall_ribbed", "wall_plain", "concrete", "slat_brown", "canopy_metal", "pale", "dark_gap")


# ================================================================ the sheet: one drawing for each kind of window, slat and joint
def cover(x, middle, wide):
    """How much of each pixel a line covers, from the places of the pixels along one way in metres."""
    pixel = abs(x.flat[1] - x.flat[0]) or abs(x[1, 0] - x[0, 0])
    return np.clip((wide / 2 + pixel / 2 - np.abs(x - middle)) / pixel, 0, 1)


def mixed(low, high, part):
    return np.asarray(low) * (1 - part[..., None]) + np.asarray(high) * part[..., None]


def glazed(size, uprights, levels, foot="#14191C", light=None, fall=0.65, wide=0.08):
    """A painter of glass with its bars: dark at the foot, a little lighter at the head. light is what shows at night, linear."""

    def painter(x, y):
        bars = np.max([np.zeros_like(x), *(cover(x, p, wide) for p in uprights), *(cover(y, p, wide) for p in levels)], axis=0)
        up = np.clip(y / size[1], 0, 1)
        glow = np.zeros((*x.shape, 3)) if light is None else (fall + (1 - fall) * up)[..., None] * light * (1 - bars)[..., None]
        return mixed(mixed(rgb(foot), rgb(GLASS_HEAD), up), rgb(BARS), bars), glow

    return painter


def louvred(size, light):
    """Brown level louvres 0.10 m apart over dark glass, and two thin bars. The light, if any, shows between the louvres."""
    glass = glazed(size, (size[0] / 3, 2 * size[0] / 3), (), light=light, wide=0.05)

    def painter(x, y):
        colour, glow = glass(x, y)
        louvre = np.max([cover(y, 0.05 + 0.10 * k, 0.065) for k in range(-1, 10)], axis=0)
        bars = np.maximum(cover(x, size[0] / 3, 0.05), cover(x, 2 * size[0] / 3, 0.05))
        louvre = louvre * (1 - bars)
        return mixed(colour, rgb(MATERIALS["slat_brown"][0]), louvre), glow * (1 - louvre)[..., None]

    return painter


def gable_louvred(x, y):
    """Two leaves of brown level louvres 0.10 m apart, with one pale upright between them."""
    louvre = np.max([cover(y, 0.05 + 0.10 * k, 0.065) for k in range(-1, 48)], axis=0)
    colour = mixed(rgb(GAP_TONE), rgb(MATERIALS["slat_brown"][0]), louvre)
    return mixed(colour, rgb(BARS), cover(x, LOUVRE_PANE[0] / 2, 0.08)), np.zeros((*x.shape, 3))


def slatted(x, _):
    """Upright brown slats 0.135 m apart."""
    slat = np.max([cover(x, 0.0675 + 0.135 * k, 0.09) for k in range(-2, 18)], axis=0)
    return mixed(rgb(GAP_TONE), rgb(MATERIALS["slat_brown"][0]), slat), np.zeros((*x.shape, 3))


def jointed(x, _):
    """White, to be multiplied by a wall's colour, with one joint in the middle."""
    return to_srgb(1 - (1 - JOINT) * cover(x, 1.49, 0.04))[..., None] * np.ones(3), np.zeros((*x.shape, 3))


def roof_glass(x, _):
    bars = np.maximum(cover(x, 0, 0.08), cover(x, (SKYLIGHT_V[1] - SKYLIGHT_V[0]) / PANES, 0.08))
    return mixed(rgb(MATERIALS["skylight"][0]), rgb(SKYLIGHT_BARS), bars), SKYLIGHT_LIGHT * (1 - bars)[..., None]


def flat_tone(colour, light=(0, 0, 0)):
    return lambda x, _: (np.tile(rgb(colour), (*x.shape, 1)), np.tile(np.asarray(light, float), (*x.shape, 1)))


def from_edge(places, start):
    return [p - start for p in places]


ROW_STEP = (ROW_U[1] - ROW_U[0] - ROW_POST) / ROW_WINDOWS
ROW_PANE = (ROW_STEP - ROW_POST, ROW_H[1] - ROW_H[0])
GABLE_PANE, LOWER_PANE = (UPPER_GLASS[1] - UPPER_GLASS[0], 5.4), (BAY[1] - BAY[0], BAND[0] - 0.2)
HALL_PANE, EAST_PANE = (BAY_WIDE - BAY_POST, BAY_H[1] - BAY_H[0]), (BAY_WIDE - BAY_POST, BAY_H[1] - EAST_FOOT)
BACK_PANE = ((BACK_GLASS[1] - BACK_GLASS[0]) / BACK_PANES, BACK_GLASS[3] - BACK_GLASS[2])
DOOR_PANE = (SLIDING[1] - SLIDING[0], SLIDING[3] - SLIDING[2])
FRONT_PANE, SIDE_PANE = (FRONT_GLASS[1] - FRONT_GLASS[0], FRONT_GLASS[3] - FRONT_GLASS[2]), (BODY_U[1] - DOOR_WEST, 5.13 - LANDING_TOP)
WING_PANE = (2.4, WING_GLASS[1] - WING_GLASS[0])
GREEN = MATERIALS["green_glass"][0]
FRONT_LINES = from_edge(FRONT_POSTS, FRONT_GLASS[0]), from_edge((0.97, 3.84), FRONT_GLASS[2])
SIDE_LINES = from_edge(SIDE_POSTS, DOOR_WEST), from_edge((0.95, 2.75, 3.38), LANDING_TOP)
DRAWINGS = {  # size in metres, pixels a metre across and up, painter
    "gable": (GABLE_PANE, (80, 72), glazed(GABLE_PANE, from_edge(UPPER_BARS, UPPER_GLASS[0]), (UPPER_CROSS - UPPER_FOOT,), light=0.45 * WARM)),
    "gable foot": (LOWER_PANE, (64, 64), glazed(LOWER_PANE, from_edge(LOWER_BARS, BAY[0]), (LOWER_CROSS - 0.2,), light=0.45 * WARM)),
    "louvres": (ROW_PANE, (56, 100), louvred(ROW_PANE, None)),
    "gable louvre": (LOUVRE_PANE, (48, 48), gable_louvred),
    "bay": (HALL_PANE, (72, 72), glazed(HALL_PANE, (), (), foot=GLASS_HEAD, light=0.40 * NEUTRAL)),
    "bay dark": (HALL_PANE, (72, 72), glazed(HALL_PANE, (), (), foot=GLASS_HEAD)),
    "back": (BACK_PANE, (64, 64), glazed(BACK_PANE, (0, BACK_PANE[0]), (BACK_PANE[1],), light=0.45 * NEUTRAL)),
    "sliding": (DOOR_PANE, (64, 64), glazed(DOOR_PANE, [DOOR_PANE[0] * k / 4 for k in range(5)], (DOOR_PANE[1],), light=0.45 * NEUTRAL)),
    "front": (FRONT_PANE, (64, 48), glazed(FRONT_PANE, *FRONT_LINES, GREEN, PAVILION_LIGHT, 0.75)),
    "side": (SIDE_PANE, (64, 48), glazed(SIDE_PANE, *SIDE_LINES, GREEN, PAVILION_LIGHT, 0.75)),
    "wing": (WING_PANE, (64, 64), glazed(WING_PANE, (0, WING_PANE[0] / 2, WING_PANE[0]), (0, 0.40, 2.30, WING_PANE[1]), GREEN)),
    "skylight": (((SKYLIGHT_V[1] - SKYLIGHT_V[0]) / PANES, 1.2), (80, 32), roof_glass),
    "slats": ((1.95, 0.5), (112, 64), slatted),
    "joint": ((2.98, 0.5), (64, 64), jointed),
    "brown": ((0.3, 0.3), (64, 64), flat_tone(MATERIALS["slat_brown"][0])),
    "lamp": ((0.3, 0.3), (64, 64), flat_tone("#C3C5C6", WARM)),
}  # fmt: skip


def packed():
    """Where each drawing lies in the sheet: left, foot, width and height in pixels, the gutters left out. Rows of falling height."""
    sizes = {name: (math.ceil(size[0] * dense[0]), math.ceil(size[1] * dense[1])) for name, (size, dense, _) in DRAWINGS.items()}
    places, x, y, tall = {}, 0, 0, 0
    for name in sorted(sizes, key=lambda n: -sizes[n][1]):
        wide, high = (s + 2 * GUTTER for s in sizes[name])
        if x + wide > SHEET:
            x, y, tall = 0, y + tall, 0
        places[name] = (x + GUTTER, y + GUTTER, *sizes[name])
        x, tall = x + wide, max(tall, high)
    if y + tall > SHEET:
        raise ValueError(f"the sheet's drawings take {y + tall} rows of pixels, and there are {SHEET}")
    return places


PLACES = packed()


def draw_sheet():
    """The colours, sRGB, and the light at night, linear, of every drawing."""
    colour, glow = np.tile(rgb("#808080"), (SHEET, SHEET, 1)), np.zeros((SHEET, SHEET, 3))
    for name, (size, _, painter) in DRAWINGS.items():
        left, foot, wide, high = PLACES[name]
        along = (np.arange(-GUTTER, wide + GUTTER) + 0.5) * size[0] / wide
        up = (np.arange(-GUTTER, high + GUTTER) + 0.5) * size[1] / high
        x, y = np.meshgrid(along, up)
        spot = np.s_[foot - GUTTER : foot + high + GUTTER, left - GUTTER : left + wide + GUTTER]
        colour[spot], glow[spot] = painter(x, y)
    return colour, glow


def on_sheet(name, across, up):
    """The place in the sheet of a point of a drawing, both given as parts of its area."""
    left, foot, wide, high = PLACES[name]
    return (left + across * wide) / SHEET, (foot + up * high) / SHEET


def from_seam():
    """How far each pixel across the seams' tile lies from the nearest seam's middle, in metres."""
    return np.abs((np.arange(TILE) + 0.5) / TILE * SEAMS % 1 - 0.5) * SEAM_TILE / SEAMS


def draw_seam_colour():
    """White, to be multiplied by the roof's colour, with a dark line along every seam."""
    pixel = SEAM_TILE / TILE
    line = np.clip((SEAM_LINE / 2 + pixel / 2 - from_seam()) / pixel, 0, 1)
    return np.tile(to_srgb(1 - (1 - SEAM_DARK) * line)[None, :, None], (TILE, 1, 3))


def draw_seams():
    """Raised seams that run up the picture."""
    off = from_seam()
    high = SEAM_SLOPE * SEAM_WIDE / math.pi / 1.05
    relief = high * np.where(off < SEAM_WIDE / 2, (1 + np.cos(2 * math.pi * off / SEAM_WIDE)) / 2, 0)
    return textures.normal_map(np.tile(relief, (TILE, 1)), SEAM_TILE, SEAM_TILE)


def draw_ribs():
    """Upright ribs with flat crests. Each begins at mid-height: shrunk until a rib is two pixels wide the relief averages to flat."""
    place_of = (np.arange(TILE) + 0.5) / TILE
    wave = np.sin(2 * math.pi * RIBS * place_of)
    relief = RIB_SLOPE / (2 * math.pi * RIBS) * np.clip(wave, -0.75, 0.75)
    return textures.normal_map(np.tile(relief, (TILE, 1)), 1, 1)


def make_materials():
    colour, glow = draw_sheet()
    sheet, light = textures.image("terminal_sheet_colour", colour), textures.image("terminal_sheet_glow", to_srgb(glow))
    seams, ribs = textures.image("roof_seams_relief", draw_seams(), data=True), textures.image("ribs_relief", draw_ribs(), data=True)
    lines = textures.image("roof_seams_colour", draw_seam_colour())
    drawn = {"base": sheet, "glow_image": light}
    images = {
        "roof_dark": {"base": lines, "normal": seams}, "wall_ribbed": {"normal": ribs}, "canopy_metal": {"normal": ribs},
        "wall_plain": {"base": sheet}, "slat_brown": {"base": sheet}, "hall_glass": drawn, "green_glass": drawn, "skylight": drawn,
    }  # fmt: skip
    own = ("slat_brown", "hall_glass", "green_glass", "skylight")  # their colours are in the sheet alone
    return {
        name: textures.material(name, "#FFFFFF" if name in own else tone, rough, reflection=shine, **images.get(name, {}))
        for name, (tone, rough, shine) in MATERIALS.items()
    }


# ================================================================ shapes
GLASS = ("hall_glass", "green_glass", "skylight")
SPOTS = {
    "roof_dark": (0.0, 0.5), "wall_ribbed": (0.25 / RIBS, 0.5), "canopy_metal": (0.25 / RIBS, 0.5), "wall_plain": on_sheet("joint", 0.2, 0.5),
    "slat_brown": on_sheet("brown", 0.5, 0.5), "hall_glass": on_sheet("bay dark", 0.5, 0.5), "green_glass": on_sheet("lamp", 0.5, 0.5),
    "skylight": on_sheet("skylight", 0.5, 0.5),
}  # fmt: skip
GROUND = (0.0, 0.15, 0.30, 1.40)
UP, DOWN = (0, 0, 1), (0, 0, -1)
feet = count()


def foot():
    """How deep the next shape goes. No two undersides lie in one plane."""
    return round(SKIRT + 0.03 * next(feet), 3)


def look(material, shade=1.0, uv=None, level=False):
    """What a face looks like. uv and shade are functions of a point, or fixed. level gives it an upright normal though it slopes a little."""
    spot = SPOTS.get(material, (0.5, 0.5))
    return material, uv or (lambda p: spot), shade if callable(shade) else (lambda p: shade), level


def drawing(material, name, x, h, axis):
    """A drawing of the sheet spread over a part of a wall: from x[0] to x[1] along axis 0 (u) or 1 (v), and two heights."""
    return look(material, uv=lambda p: on_sheet(name, (p[axis] - x[0]) / (x[1] - x[0]), (p[2] - h[0]) / (h[1] - h[0])))


def ribbed(axis, shade=1.0):
    return look("wall_ribbed", shade, lambda p: (p[axis] / GABLE_TILE, p[2] / GABLE_TILE))


def lapped(axis, shade=1.0):
    return look("wall_ribbed", shade, lambda p: (p[2] / LAP_TILE, p[axis] / LAP_TILE))


def split(ring, height):
    """The parts of an upright face under and over a height."""
    parts = []
    for side in (-1, 1):
        kept = []
        for a, b in zip(ring, [*ring[1:], ring[0]]):
            da, db = (a[2] - height) * side, (b[2] - height) * side
            if da >= 0:
                kept.append(a)
            if da * db < 0:
                kept.append(np.round(a + (b - a) * da / (da - db), 5))
        parts.append(kept)
    return parts


class Shell:
    """One closed shape made of flat faces. Faces need not share all their corners: every edge is given those that lie on it."""

    def __init__(self, name):
        self.name, self.faces = name, []

    def add(self, corners, what, out, holes=(), loose=()):
        """out is a rough outward direction. holes are outlines left open, loose are extra points inside, where shade or height changes."""
        ring = [np.round(np.asarray(p, float), 5) for p in corners]
        holes, out = [[np.round(np.asarray(p, float), 5) for p in hole] for hole in holes], np.asarray(out, float)
        rings = [ring]
        if abs(out[2]) < 0.3 and what[0] not in GLASS and not holes:  # rows for the darkening at the ground
            for g in GROUND:
                rings = [part for r in rings for part in (split(r, g) if min(p[2] for p in r) < g < max(p[2] for p in r) else [r])]
        self.faces += [(r, what, out, holes, loose) for r in rings]

    @staticmethod
    def _noded(ring, nodes):
        found = []
        for a, b in zip(ring, [*ring[1:], ring[0]]):
            long = np.linalg.norm(b - a)
            if long < 1e-4:
                continue
            along = (nodes - a) @ (b - a) / long
            off = np.linalg.norm(nodes - a - np.outer(along, (b - a) / long), axis=1)
            on = np.flatnonzero((off < 3e-5) & (along > 1e-4) & (along < long - 1e-4))
            found += [a, *(nodes[i] for i in on[np.argsort(along[on])])]
        return found

    def solid(self):
        made = Solid(self.name)
        nodes = np.unique(np.array([p for ring, _, _, holes, _ in self.faces for r in (ring, *holes) for p in r]), axis=0)
        for ring, (material, uv, shade, level), out, holes, loose in self.faces:
            rings = [self._noded(r, nodes) for r in (ring, *holes)]
            flat = [i for i in range(3) if i != int(np.argmax(np.abs(out)))]
            points, edges = [], []
            for r in rings:
                edges += [(len(points) + i, len(points) + (i + 1) % len(r)) for i in range(len(r))]
                points += r
            points += [np.asarray(p, float) for p in loose]
            seen = [tuple(p[flat]) for p in points]
            outlines = [[p[flat] for p in r] for r in rings]
            _, _, faces, came, *_ = delaunay_2d_cdt(seen, edges, [], 0, 1e-7)
            kept = []
            for face in faces:
                corner = [points[came[i][0]] for i in face]
                middle = np.mean([p[flat] for p in corner], axis=0)
                if inside(middle, outlines[0]) and not any(inside(middle, hole) for hole in outlines[1:]):
                    kept.append(corner)
            # All triangles come wound one way. The largest one tells which way that is, and the face's normal: a sliver's own is noise.
            normal = max((np.cross(b - a, c - a) for a, b, c in kept), key=np.linalg.norm)
            turned, normal = normal @ out < 0, normalised(normal * np.sign(normal @ out))
            for corner in kept:
                corner = corner[::-1] if turned else corner
                upright = abs(out[2]) < 0.3 and material not in GLASS
                tones = [shade(p) * (ground_shade(p[2]) if upright else 1.0) for p in corner]
                made.face(corner, material, [uv(p) for p in corner], [np.sign(out[2]) * np.array(UP) if level else normal] * 3, tones)
        return made


def wall(shell, ends, low, high, out, cells, base):
    """An upright wall between two points seen from above, with flush cells (from, to, foot, head, look) in it; the last one wins.
    low and high are its foot and head at both ends. from and to count along u or v, whichever way the wall runs."""
    a, b = (np.asarray(p, float) for p in ends)
    axis = 0 if abs(b[0] - a[0]) > abs(b[1] - a[1]) else 1
    if a[axis] > b[axis]:
        a, b, low, high = b, a, low[::-1], high[::-1]
    span = (a[axis], b[axis])
    line = lambda pair: lambda x: float(np.interp(x, span, pair))
    under, over = line(low), line(high)
    cells = [c for c in cells if c[0] < span[1] - 1e-6 and c[1] > span[0] + 1e-6]
    cuts = sorted({*span, *(round(x, 5) for c in cells for x in c[:2] if span[0] + 1e-4 < x < span[1] - 1e-4)})
    rows = sorted({round(h, 5) for c in cells for h in c[2:4] if max(low) + 1e-4 < h < min(high) - 1e-4})
    levels = [under, *((lambda x, h=h: h) for h in rows), over]

    def which(x, h):
        return max((k for k, c in enumerate(cells) if c[0] < x < c[1] and c[2] < h < c[3]), default=-1)

    open_runs = {}
    for r, (foot_of, head_of) in enumerate(pairwise(levels)):
        runs = []
        for x0, x1 in pairwise(cuts):
            middle = (x0 + x1) / 2
            k = which(middle, (foot_of(middle) + head_of(middle)) / 2)
            if runs and runs[-1][2] == k:
                runs[-1][1] = x1
            else:
                runs.append([x0, x1, k])
        still = {}
        for run in map(tuple, runs):
            still[run] = open_runs.pop(run, r)
        for run, start in open_runs.items():
            _pane(shell, (a, b, axis), run, (levels[start], levels[r]), (out, cells, base))
        open_runs = still
    for run, start in open_runs.items():
        _pane(shell, (a, b, axis), run, (levels[start], levels[-1]), (out, cells, base))


def _pane(shell, line, run, heights, looks):
    (a, b, axis), (x0, x1, k), (foot_of, head_of), (out, cells, base) = line, run, heights, looks
    at = lambda x: a + (b - a) * (x - a[axis]) / (b[axis] - a[axis])
    corners = [(*at(x0), foot_of(x0)), (*at(x1), foot_of(x1)), (*at(x1), head_of(x1)), (*at(x0), head_of(x0))]
    corners = [c for i, c in enumerate(corners) if math.dist(c, corners[i - 1]) > 1e-4]
    if len(corners) > 2:
        shell.add(corners, cells[k][4] if k >= 0 else base, (*out[:2], 0))


def rectangle(u, v):
    return [(u[0], v[0]), (u[1], v[0]), (u[1], v[1]), (u[0], v[1])]


def raised(outline, height):
    height = height if callable(height) else lambda u, v, h=height: h
    return [(*p, height(*p)) for p in outline]


def block(name, outline, low, high, looks, cells=()):
    """A closed block over an outline, anticlockwise. low and high are heights or functions of u and v; looks are (sides, top, foot).
    cells are flush cells for wall(), each with the outward direction of its wall in front."""
    shell, (sides, top, under) = Shell(name), looks if isinstance(looks[0], tuple) else (looks, looks, looks)
    base, lid = raised(outline, low), raised(outline, high)
    for i in range(len(outline)):
        j = (i + 1) % len(outline)
        out = (base[j][1] - base[i][1], base[i][0] - base[j][0], 0)
        here = [c for way, *c in cells if np.dot(way, out) > 0.9 * np.linalg.norm(out)]
        wall(shell, (outline[i], outline[j]), (base[i][2], base[j][2]), (lid[i][2], lid[j][2]), out, here, sides)
    shell.add(lid, top, UP)
    shell.add(base, under, DOWN)
    return shell.solid()


def post(name, middle, wide, low, high, material="pale"):
    """An upright square post. Its head is cut on the slant, so that nothing level lies hidden in what it carries."""
    (u, v), half = middle, wide / 2
    outline = rectangle((u - half, u + half), (v - half, v + half))
    return block(name, outline, low, lambda x, _: high + 0.35 * (x - u), look(material))


def profile(name, axis, reach, section, looks):
    """A section, anticlockwise with height up and u or v to the right, drawn along the other direction. looks has one for each edge
    of the section, or one for all; the last one is for both ends."""
    shell, looks = Shell(name), looks if isinstance(looks, list) else [looks] * (len(section) + 1)
    at = lambda s, along: (along, *s) if axis == 0 else (s[0], along, s[1])
    for i, (s, t) in enumerate(zip(section, [*section[1:], section[0]])):
        out = (0, t[1] - s[1], s[0] - t[0]) if axis == 0 else (t[1] - s[1], 0, s[0] - t[0])
        shell.add([at(s, reach[0]), at(t, reach[0]), at(t, reach[1]), at(s, reach[1])], looks[i], normalised(out))
    for along, way in zip(reach, (-1, 1)):
        shell.add([at(s, along) for s in section], looks[-1], (way, 0, 0) if axis == 0 else (0, way, 0))
    return shell.solid()


class Terraces:
    """Level or sloping fields seen from above, with upright steps between them and walls down to the undersides round them.

    tops and bottoms each fill the same outline. A field is (corners anticlockwise, height(u, v), look, holes, loose points).
    clad(ends, low, high, out) puts up each step and wall.
    """

    def __init__(self, shell, tops, bottoms, clad):
        self.shell, self.clad = shell, clad
        every = {self._key(p) for field in (*tops, *bottoms) for ring in (field[0], *field[3]) for p in ring}
        self.nodes = np.array(sorted(every))
        edges = [self._fill(fields, up) for fields, up in ((tops, 1), (bottoms, -1))]
        for found, up in zip(edges, (1, -1)):
            for (a, b), height in found.items():
                other = found.get((b, a))
                if other and a < b:
                    self._step(a, b, height, other, up)
                elif not other and up > 0:
                    under = edges[1][a, b]
                    self.clad((a, b), (under(*a), under(*b)), (height(*a), height(*b)), (b[1] - a[1], a[0] - b[0]))

    @staticmethod
    def _key(p):
        return round(float(p[0]), 5), round(float(p[1]), 5)

    def _noded(self, ring):
        found = []
        for a, b in zip(ring, [*ring[1:], ring[0]]):
            a, b = np.array(self._key(a)), np.array(self._key(b))
            long = np.linalg.norm(b - a)
            along = (self.nodes - a) @ (b - a) / long
            off = np.linalg.norm(self.nodes - a - np.outer(along, (b - a) / long), axis=1)
            on = np.flatnonzero((off < 2e-5) & (along > -1e-6) & (along < long - 1e-6))
            found += [self._key(self.nodes[i]) for i in on[np.argsort(along[on])]]
        return found

    def _fill(self, fields, up):
        edges = {}
        for corners, height, what, holes, loose in fields:
            ring, holes = self._noded(corners), [self._noded(hole) for hole in holes]
            self.shell.add(raised(ring, height), what, (0, 0, up), [raised(hole, height) for hole in holes], [(*p, height(*p)) for p in loose])
            edges |= {pair: height for pair in zip(ring, [*ring[1:], ring[0]])}
            for hole in holes:  # the field lies on the right of a hole's way
                edges |= {(b, a): height for a, b in zip(hole, [*hole[1:], hole[0]])}
        return edges

    def _step(self, a, b, left, right, up):
        """The step between two fields. The left one lies on the left of the way from a to b, and the higher one keeps its face."""
        rise = [left(*p) - right(*p) for p in (a, b)]
        if max(map(abs, rise)) < 1e-5:
            return
        if min(rise) < -1e-5 and max(rise) > 1e-5:
            raise ValueError(f"two fields cross between {a} and {b}: put a corner where they meet")
        turn = up if sum(rise) > 0 else -up
        low, high = (left, right) if sum(rise) < 0 else (right, left)
        self.clad((a, b), (low(*a), low(*b)), (high(*a), high(*b)), ((b[1] - a[1]) * turn, (a[0] - b[0]) * turn))


# ================================================================ the halls
def hall_top(hall, b):
    return hall["ridge"] - hall["slope"] * abs(b - hall["middle"])


def hall_roof(shell, hall, at, cap):
    """Both slopes, the edge all round and the soffits, which rise to the walls."""
    (a0, a1), (wa0, wa1), top = hall["a"], hall["wall_a"], lambda b: hall_top(hall, b)
    seams, plain, dark = look("roof_dark", uv=lambda p: (p[at.along] / SEAM_TILE, p[1 - at.along] / SEAM_TILE)), look("roof_dark"), look("roof_dark")
    face, under, middle = look("wall_plain"), look("wall_plain", UNDER), hall["middle"]
    for be, wb in zip(hall["b"], hall["wall_b"]):
        side = 1 if be > middle else -1
        out = at(0, side, 0) - at(0, 0, 0)
        breaks = [be, middle + side * cap, middle] if cap else [be, middle]
        for (b0, b1), what in zip(pairwise(breaks), (seams, plain)):
            shell.add([at(a0, b0, top(b0)), at(a1, b0, top(b0)), at(a1, b1, top(b1)), at(a0, b1, top(b1))], what, UP)
        rows = (0, -EDGE_DARK, -EDGE)
        for (r0, r1), what in zip(pairwise(rows), (dark, face)):
            shell.add([at(a, be, top(be) + r) for a, r in ((a0, r0), (a1, r0), (a1, r1), (a0, r1))], what, out)
            for (b0, b1), (a, way) in product(pairwise(breaks), ((a0, -1), (a1, 1))):
                shell.add([at(a, b, top(b) + r) for b, r in ((b0, r0), (b1, r0), (b1, r1), (b0, r1))], what, at(way, 0, 0) - at(0, 0, 0))
        inner = lambda b: top(b) - EDGE + SOFFIT_RISE
        shell.add([at(a0, be, top(be) - EDGE), at(a1, be, top(be) - EDGE), at(wa1, wb, inner(wb)), at(wa0, wb, inner(wb))], under, DOWN)
        for a, wa in ((a0, wa0), (a1, wa1)):
            corners = [at(a, be, top(be) - EDGE), at(a, middle, top(middle) - EDGE), at(wa, middle, inner(middle)), at(wa, wb, inner(wb))]
            shell.add(corners, under, DOWN)


def hall(name, sizes, low, sides, cap=0.0):
    """A gabled hall from its foot to its ridge. sides holds the cells and the ground of each wall: the two long ones, then the two gables."""
    shell, axis = Shell(name), 0 if sizes is SOUTH else 1

    def at(a, b, h):
        return np.array([a, b, h] if axis == 0 else [b, a, h], float)

    at.along = axis
    hall_roof(shell, sizes, at, cap)
    (wa0, wa1), (wb0, wb1), middle = sizes["wall_a"], sizes["wall_b"], sizes["middle"]
    head = lambda b: hall_top(sizes, b) - EDGE + SOFFIT_RISE
    plan = lambda a, b: tuple(at(a, b, 0)[:2])
    for b, way, (cells, base) in zip((wb0, wb1), (-1, 1), sides[:2]):
        wall(shell, (plan(wa0, b), plan(wa1, b)), (low, low), (head(b),) * 2, at(0, way, 0), cells, base)
    for a, way, (cells, base) in zip((wa0, wa1), (-1, 1), sides[2:]):
        # A cell that ends under the slope needs a piece of wall whose head lies over it all along.
        ends = {x for c in cells if head(wb0) < c[3] < sizes["ridge"] for x in c[:2]}
        for b0, b1 in pairwise(sorted({wb0, middle, wb1, *ends})):
            wall(shell, (plan(a, b0), plan(a, b1)), (low, low), (head(b0), head(b1)), at(way, 0, 0), cells, base)
    shell.add([at(a, b, low) for a, b in ((wa0, wb0), (wa1, wb0), (wa1, wb1), (wa0, wb1))], look("dark_gap"), DOWN)
    return shell.solid()


def south_gable(foot_top):
    """The glazed bay in one of the south hall's gables: glass in the middle, slats on both sides, a band, glass again and a concrete foot."""
    upper, lower = (UPPER_FOOT, UPPER_FOOT + GABLE_PANE[1]), (0.2, BAND[0])
    slat = lambda v: look("slat_brown", uv=lambda p: on_sheet("slats", (p[1] - v) / 1.95, 0.2 + 0.6 * p[2] / 10))
    return [
        (0, 99, *GABLE_JOINT, look("wall_ribbed", JOINT)),
        (*BAY, -9, foot_top, look("concrete")),
        (*BAY, foot_top, BAND[0], drawing("hall_glass", "gable foot", BAY, lower, 1)),
        (*BAY, *BAND, look("wall_plain")),
        (*UPPER_GLASS, UPPER_FOOT, 99, drawing("hall_glass", "gable", UPPER_GLASS, upper, 1)),
        (BAY[0], UPPER_GLASS[0], SLAT_FOOT, 99, slat(BAY[0])),
        (UPPER_GLASS[1], BAY[1], SLAT_FOOT, 99, slat(UPPER_GLASS[1])),
    ]


def window_row(posts, material, name):
    """The window row under the south hall's eaves: a band of posts and seven windows in it, with the material and the drawing of their panes."""
    cells = [(*ROW_U, *ROW_H, posts)]
    for k in range(ROW_WINDOWS):
        reach = (ROW_U[0] + ROW_STEP * k + ROW_POST, ROW_U[0] + ROW_STEP * (k + 1))
        cells.append((*reach, *ROW_H, drawing(material, name, reach, ROW_H, 0)))
    return cells


def build_south_hall():
    joints = [(u - 1.49, u + 1.49, DARK_STRIP[1], ROW_H[0], drawing("wall_plain", "joint", (u - 1.49, u + 1.49), (3.4, 5.4), 0)) for u in ROD_U]
    courtyard = window_row(look("pale"), "hall_glass", "bay dark")  # M: clear glass, no louvres
    louvres = window_row(look("wall_plain", 0.20), "slat_brown", "louvres")  # not in glass, which mirrors the sky at a slant
    tower_side = [*louvres, *joints, (-99, 99, *DARK_STRIP, look("dark_gap"))]  # M: the posts are dark on this side
    tower_side += [(u - 0.6, u + 0.6, -9, 2.3, look("pale")) for u in DOORS] + [(*ROLLER[:2], -9, ROLLER[2], look("pale", 0.9))]
    plain, gable = look("wall_plain"), ribbed(1)
    yield hall("south hall", SOUTH, foot(), [(tower_side, plain), (courtyard, plain), (south_gable(0.6), gable), (south_gable(0.2), gable)], CAP)


def build_hung_canopy(broken):
    """The closed canopy on slanting rods along the south hall's tower side."""
    (low, high), wall_v = HUNG_H, SOUTH["wall_b"][0]
    section = [(HUNG_V, low), (wall_v + 0.05, low + 0.03), (wall_v + 0.05, high), (HUNG_V, high - 0.05)]
    pale = look("pale")
    yield profile("hung canopy", 0, HUNG_U, section, [look("pale", UNDER), pale, pale, pale, pale])
    way = normalised(np.subtract(ROD[1], ROD[0]))
    side = np.array([-way[1], way[0]]) * 0.025
    ends = [np.array(ROD[0]) - 0.05 * way, np.array(ROD[1]) + 0.06 * way]
    square = ((-0.025, -1), (0.025, -1), (0.025, 1), (-0.025, 1))
    for u in ROD_U[1:] if broken else ROD_U:
        yield chain("rod", [[(u + s, *(end + t * side)) for s, t in square] for end in ends], "pale", ROD_TONE)


def north_row(low, light_side):
    """Twelve bays of clear glass between pale posts, from low up."""
    ends = (BAY_V - BAY_POST / 2, BAY_V + PANES * BAY_WIDE + BAY_POST / 2)
    cells = [(*ends, low, BAY_H[1], look("pale"))]
    for k in range(PANES):
        reach = (BAY_V + k * BAY_WIDE + BAY_POST / 2, BAY_V + (k + 1) * BAY_WIDE - BAY_POST / 2)
        name = "bay dark" if (k if light_side else PANES - 1 - k) in DARK_BAYS else "bay"
        cells.append((*reach, low, BAY_H[1], drawing("hall_glass", name, reach, (low, BAY_H[1]), 1)))
    return cells


def build_north_hall():
    sides = [(north_row(BAY_H[0], True), ribbed(1)), (north_row(EAST_FOOT, False), ribbed(1))]
    louvre = drawing("slat_brown", "gable louvre", LOUVRE_U, (LOUVRE_FOOT, LOUVRE_FOOT + LOUVRE_PANE[1]), 0)
    sides += [([(*LOUVRE_U, LOUVRE_FOOT, 99, louvre)], ribbed(0)), ([], ribbed(0))]
    yield hall("north hall", NORTH, 4.5, sides)
    shell, (u0, u1), (v0, v1) = Shell("skylight"), SKYLIGHT_U, SKYLIGHT_V
    middle, pale, under = sum(SKYLIGHT_U) / 2, look("pale"), lambda u: hall_top(NORTH, u) - 0.12
    ridge = NORTH["middle"]
    step = (v1 - v0) / PANES
    long = math.dist((u0, KERB_TOP), (middle, SKYLIGHT_TOP))
    for u, way in ((u0, -1), (u1, 1)):
        shell.add([(u, v0, under(u)), (u, v1, under(u)), (u, v1, KERB_TOP), (u, v0, KERB_TOP)], pale, (way, 0, 0))
        shell.add([(u, v0, under(u)), (u, v1, under(u)), (ridge, v1, under(ridge)), (ridge, v0, under(ridge))], look("dark_gap"), DOWN)
        for k in range(PANES):
            v = v0 + step * k
            glass = look("skylight", uv=lambda p, v=v, u=u: on_sheet("skylight", (p[1] - v) / step, math.dist((p[0], p[2]), (u, KERB_TOP)) / long))
            corners = [(u, v, KERB_TOP), (u, v + step, KERB_TOP), (middle, v + step, SKYLIGHT_TOP), (middle, v, SKYLIGHT_TOP)]
            shell.add(corners, glass, UP)
    for v, way in ((v0, -1), (v1, 1)):
        ring = [(u0, under(u0)), (ridge, under(ridge)), (u1, under(u1)), (u1, KERB_TOP), (middle, SKYLIGHT_TOP), (u0, KERB_TOP)]
        shell.add([(u, v, h) for u, h in ring], pale, (0, way, 0))
    yield shell.solid()


# ================================================================ the low roofs, one shape with all their outer walls
def patch_tone(u, v):
    """Soft patches some 6 m wide, 3 L* at most."""
    wave = math.sin(0.50 * u + 0.23 * v + 1.3) * math.sin(0.47 * v - 0.19 * u + 0.4)
    return 1 - 0.065 * (0.5 + 0.5 * wave)


def white(old=False):
    tone = OLD_ROOF if old else 1.0
    return look("roof_white", lambda p: tone * patch_tone(p[0], p[1]), level=True)


def spread(ring, holes, step, margins):
    """Points inside a field, where its height and tone are worked out. margins is how far the first and last of them stand from its ends."""
    u, v = np.array(ring).T
    clear = lambda p, hole: any(q[0] - 0.3 < p[0] < q[1] + 0.3 and q[2] - 0.3 < p[1] < q[3] + 0.3 for q in hole)
    boxes = [(min(a), max(a), min(b), max(b)) for a, b in (np.array(h).T for h in holes)]
    rows = lambda x, ends: np.linspace(x.min() + ends[0], x.max() - ends[1], max(2, round((np.ptp(x) - sum(ends)) / step) + 1)).round(3)
    grid = [(float(x), float(y)) for x in rows(u, margins[0]) for y in rows(v, margins[1])]
    beside = lambda p: all(inside((p[0] + x, p[1] + y), ring) for x, y in ((0.4, 0), (-0.4, 0), (0, 0.4), (0, -0.4)))
    return [p for p in grid if beside(p) and not clear(p, boxes)]


def falling(height, west=None, east=None, south=None, north=None):
    """A deck that falls away from the rims at the given places. height is its height along them."""

    def at(x, y):
        off = [x - west if west is not None else 99, east - x if east is not None else 99]
        off += [y - south if south is not None else 99, north - y if north is not None else 99]
        return height - FALL * min(1.0, max(0.0, min(off)) / FALL_LONG)

    return at


def field(ring, height, what, holes=(), step=3.0, margins=((1.1, 1.1), (1.3, 1.3))):
    height = height if callable(height) else lambda u, v, h=height: h
    return ring, height, what, holes, spread(ring, holes, step, margins) if what[0] == "roof_white" and step else ()


HALL_PIT = rectangle((NORTH["wall_b"][0] + 0.05, NORTH["wall_b"][1] - 0.05), (NORTH["wall_a"][0] + 0.05, NORTH["wall_a"][1] - 0.05))
BODY_NOTCH = (WALL_U - 0.15, BODY_V[0] + 0.05, BODY_V[1] - 0.05)  # the wing's roof stops inside the pavilion


def slope(_, v):
    return float(np.interp(v, SLOPE_V, SLOPE_H))


def wing_height(u, _):
    return float(np.interp(u, (WING_WEST, WING_RIDGE, 13.5), (3.95, 4.07, 3.93)))


def lane_height(u, _):
    """The lane falls away behind its rim as the decks do, and comes back to its own height."""
    return float(np.interp(u, LANE_BENDS, (LANE, LANE - FALL, LANE)))


def rim_top(height, axis, face, inward):
    """The top of a rim that falls away from its outer face, which lies at a place along u (axis 0) or v (axis 1)."""
    return lambda *p: height - RIM_FALL * inward * (p[axis] - face) / DECK


def main_fields():
    """The main block with its rims, the lane beside the south hall, the notch over the gate canopy and the upstand."""
    roof, rim = white(), look("roof_white", RIM_TONE)
    east, inner, top = -24.1, FRONT + DECK, NORTH_FACE - DECK
    plant = [p for p in PLANT if p[0][0] < -24.2]
    deck = [(inner, 31.8), (-61, 31.8), (-61, 31.2), (east, 31.2)]
    for (p0, _), (q0, q1), _ in plant:
        deck += [(east, q0), (p0, q0), (p0, q1), (east, q1)]
    deck += [(east, top), (inner, top)]
    return [
        field([(FRONT, 31.2), (inner, 31.8), (inner, top), (FRONT, NORTH_FACE)], rim_top(RIM, 0, FRONT, 1), rim, step=0),
        field([(FRONT, NORTH_FACE), (inner, top), (east, top), (east, NORTH_FACE)], rim_top(RIM, 1, NORTH_FACE, -1), rim, step=0),
        field([(FRONT, 31.2), (-61, 31.2), (-61, 31.8), (inner, 31.8)], rim_top(RIM, 1, 31.2, 1), rim, step=0),
        field(deck, falling(MAIN, west=inner, north=top), roof, [HALL_PIT], margins=((FALL_LONG, FALL_LONG), (1.3, FALL_LONG))),
        field(HALL_PIT, 3.6, look("dark_gap")),
        *(field(rectangle(u, (INTO_HALL, 31.2)), lane_height, roof) for u in pairwise((*LANE_BENDS, east))),
        field(rectangle((-65.0, -64.4), (INTO_HALL, 31.2)), rim_top(5.22, 0, -65.0, 1), rim, step=0),
        field(rectangle((FRONT, -65.0), (INTO_HALL, 31.2)), lambda u, _: 3.88 + 0.07 * (u - FRONT), look("canopy_metal")),
        *(field(rectangle(u, v), h, look("pale")) for u, v, h in plant),
        field(rectangle((east, -23.72), (INTO_HALL, 27.6)), 6.15, rim, step=0),
        field(rectangle((east, TICKET_WEST), (27.6, NORTH_FACE)), UPSTAND, rim, step=0),
    ]


def ticket_fields():
    """The ticket hall: a long slope, then a level deck behind rims."""
    roof, rim, edge = white(old=True), look("roof_white", RIM_TONE), WING_WEST - DECK
    (v0, v1), step, top = SLOPE_V, 51.2, NORTH_FACE - DECK
    plant = [p for p in PLANT if -24 < p[0][0] < -10]
    south, north = ([rectangle(u, v) for u, v, _ in plant if (v[0] > step) == far] for far in (False, True))
    corners = [(edge, step + DECK), (WING_WEST, step), (WING_WEST, NORTH_FACE), (edge, top)]  # the rims are mitred there
    return [
        field(rectangle((TICKET_WEST, WING_WEST), (v0, v1)), slope, roof, south),
        field(rectangle((TICKET_WEST, WING_WEST), (v1, step)), slope, roof),
        field([(TICKET_WEST, step), *corners[1::-1], (TICKET_WEST, step + DECK)], rim_top(RIM, 1, step, 1), rim, step=0),
        field(corners, rim_top(RIM, 0, WING_WEST, -1), rim, step=0),
        field([(TICKET_WEST, top), *corners[:1:-1], (TICKET_WEST, NORTH_FACE)], rim_top(RIM, 1, NORTH_FACE, -1), rim, step=0),
        field(
            rectangle((TICKET_WEST, edge), (step + DECK, top)),
            falling(TICKET, TICKET_WEST, edge, step + DECK, top),
            roof,
            north,
            margins=((FALL_LONG, FALL_LONG),) * 2,
        ),
        *(field(rectangle(u, v), h, look("pale")) for u, v, h in plant),
    ]


def wing_fields():
    """The east wing. Its rim and roof stop where the pavilion stands over them."""
    roof, rim, (low, high) = white(old=True), look("roof_white", RIM_TONE), (9.0, 52.3)
    inner, west, (notch, n0, n1), k = EAVE_U - DECK, WING_WEST - DECK, BODY_NOTCH, DECK
    deck = [(WING_WEST, low + k), (inner, low + k), (inner, n0), (notch, n0), (notch, n1), (inner, n1), (inner, high - k), (WING_WEST, high - k)]
    meet = float(np.interp(-wing_height(WING_WEST, 0), [-SLOPE_H[0], -SLOPE_H[1]], SLOPE_V))  # where the ticket hall's slope sinks under the wing
    deck.append((WING_WEST, meet))
    plant = [p for p in PLANT if p[0][0] > 0]
    pair = [(2.5, 13), (6.8, 13), (6.8, 15.3), (4.6, 15.3), (4.6, 17.5), (2.5, 17.5)]
    kerbs = [(0, 23), (6.2, 23), (6.2, 22), (8.2, 22), (8.2, 27.2), (6.2, 27.2), (6.2, 23.9), (4.75, 23.9), (4.75, 40.5), (4.05, 40.5)]
    kerbs += [(4.05, 23.9), (0, 23.9)]
    holes = [pair, kerbs, *(rectangle(u, v) for u, v, _ in plant[3:])]
    around = [(west, low), (EAVE_U, low), (EAVE_U, n0), (inner, n0), (inner, low + k), (WING_WEST, low + k), (WING_WEST, 30.1), (west, 30.1)]
    ring, height, what, _, loose = field(deck, wing_height, roof, holes)
    along = [v for v in np.arange(10.5, 51, 1.5) if not 12.6 < v < 15.7 and not 21.6 < v < 42.9]
    loose = [p for p in loose if abs(p[0] - WING_RIDGE) > 0.8] + [(WING_RIDGE, v) for v in along]
    return [
        (ring, height, what, holes, loose),
        field(around, WING_RIM, rim, step=0),
        field([(inner, n1), (EAVE_U, n1), (EAVE_U, high), (7.4, high), (7.4, high - k), (inner, high - k)], WING_RIM, rim, step=0),
        field(rectangle((-0.4, 7.4), (high - k, high)), 4.37, rim, step=0),
        field(rectangle((WING_WEST, -0.4), (high - k, high)), WING_RIM, rim, step=0),
        field(rectangle((-0.4, 7.4), (high, 58.3)), lambda _, v: 4.36 - 0.11 * (v - high) / 6, roof),
        *(field(rectangle(u, v), h, look("pale")) for u, v, h in plant),
        *(field(rectangle(u, v), h, rim, step=0) for u, v, h in KERBS),
    ]


def low_outline(eaves):
    """The outline of all low roofs, or, without the wing's eaves, of the walls that stand on the ground."""
    notch, n0, n1 = BODY_NOTCH
    ring = [(FRONT, INTO_HALL), (-23.72, INTO_HALL), (-23.72, 27.6), (TICKET_WEST, 27.6), (TICKET_WEST, 30.1), (WING_WEST - DECK, 30.1)]
    ring += [(WING_WEST - DECK, 9.0)]
    ring += [(EAVE_U, 9.0), (EAVE_U, n0), (notch, n0), (notch, n1), (EAVE_U, n1), (EAVE_U, 52.3)] if eaves else []
    ring += [] if eaves else [(WALL_U, 9.0), (WALL_U, n0), (notch, n0), (notch, n1), (WALL_U, n1), (WALL_U, 52.3)]
    return ring + [(7.4, 52.3), (7.4, 58.3), (-0.4, 58.3), (-0.4, 52.3), (WING_WEST, 52.3), (WING_WEST, NORTH_FACE), (FRONT, NORTH_FACE)]


def front_cells():
    """The airfield front: lapped wall over the canopy, dark glass and sliding doors under it. Everything else there is a dark gap."""
    v0, v1, *glass = BACK_GLASS
    long = (v1 - v0) / BACK_PANES
    cells = [(0, 99, LAP_FOOT, 9, lapped(1))] + [(v - 0.02, v + 0.02, LAP_FOOT, 9, lapped(1, JOINT)) for v in LAP_JOINTS]
    for k in range(BACK_PANES):
        reach = (v0 + k * long, v0 + (k + 1) * long)
        cells.append((*reach, *glass, drawing("hall_glass", "back", reach, glass, 1)))
    return [*cells, (*SLIDING, drawing("hall_glass", "sliding", SLIDING[:2], SLIDING[2:], 1))]


def low_cladding(shell):
    """What each step and outer wall of the low roofs is made of."""
    plain, wing, wall_top = look("wall_plain"), look("wall_plain", WING_TONE), look("roof_white")
    front, north = front_cells(), [(-99, -24.1, LAP_FOOT, 9, lapped(0))]
    north += [(FRONT + 4.5 * n - 0.02, FRONT + 4.5 * n + 0.02, LAP_FOOT, 9, lapped(0, JOINT)) for n in range(1, 10)]
    dark_edge = [(-99, 99, WING_RIM - 0.12, 9, look("roof_dark"))]
    holds = lambda places, p: any(u[0] < p[0] < u[1] and v[0] < p[1] < v[1] for u, v, *_ in places)

    def clad(ends, low, high, out):
        middle, way = np.mean(ends, axis=0), normalised(np.array(out, float))
        behind = middle - 0.01 * way  # just inside what the step belongs to
        u, v = middle
        cells, base = [], plain
        if holds(PLANT, behind):
            base = look("pale")
        elif holds(KERBS, behind):
            base = wall_top
        elif abs(u - FRONT) < 1e-3 and way[0] < 0:
            cells, base = front, look("dark_gap")
        elif abs(v - NORTH_FACE) < 1e-3 and way[1] > 0:
            cells = north
        elif abs(u + 65.0) < 1e-3 and way[0] < 0:
            base = look("slat_brown")
        elif abs(u - EAVE_U) < 1e-3:
            cells, base = dark_edge, wing
        elif u > WING_WEST - DECK - 0.01 and (min(low) < 1 or max(high) < 4.4):
            base = wing if min(low) < 3.9 else wall_top
        elif min(low) > 4.8 and max(high) < 5.7 and u < WING_WEST:
            base = wall_top  # a rim's inner face
        wall(shell, ends, low, high, out, cells, base)

    return clad


def eave_under(u, _):
    """The underside of the wing's eave over the road side."""
    return float(np.interp(u, (WALL_U, EAVE_U), (3.87, 3.77)))


def build_low_roofs():
    shell = Shell("low roofs")
    under, deep, soffit = look("wall_plain", WING_TONE * UNDER), foot(), eave_under
    n0, n1 = BODY_NOTCH[1:]
    bottoms = [
        (low_outline(eaves=False), lambda *_: deep, look("dark_gap"), (), ()),
        (rectangle((WALL_U, EAVE_U), (9.0, n0)), soffit, under, (), ()),
        (rectangle((WALL_U, EAVE_U), (n1, 52.3)), soffit, under, (), ()),
    ]
    Terraces(shell, [*main_fields(), *ticket_fields(), *wing_fields()], bottoms, low_cladding(shell))
    yield shell.solid()


def build_lean_tos():
    """Closed blocks with an eave: walls 0.3 m behind the edge (S). Their roofs run on into the walls they lean on."""
    metal, side, under = look("canopy_metal", uv=lambda p: (p[0] / CANOPY_TILE, p[1] / CANOPY_TILE)), look("wall_plain"), look("wall_plain", UNDER)
    along_v = look("canopy_metal", uv=lambda p: (p[1] / CANOPY_TILE, p[0] / CANOPY_TILE))
    deep = foot()
    section = [(27.45, deep), (30.3, deep), (30.3, 3.0), (30.12, 3.42), (27.15, 3.20), (27.15, 3.05), (27.45, 3.12)]
    yield profile("courtyard lean-to", 0, (TICKET_WEST + 0.02, -1.9), section, [under, side, side, metal, side, under, side, side])
    deep = foot()
    section = [(63.5, deep), (65.7, deep), (65.7, 2.96), (66.0, 2.89), (66.0, 3.04), (63.63, 3.10), (63.5, 2.7)]
    yield profile("north lean-to", 0, (-21.7, -1.8), section, [under, side, under, side, metal, side, side, side])
    deep = foot()
    section = [(-3.9, deep), (-1.8, deep), (-1.8, 3.3), (-1.98, 3.88), (-4.2, 3.35), (-4.2, 3.20), (-3.9, 3.27)]
    yield profile("west eave", 1, (9.5, 28.0), section, [under, side, side, along_v, side, under, side, side])
    yield block("link", rectangle((-49.0, -45.6), (NORTH_FACE - 0.05, 64.6)), foot(), 3.0, look("wall_plain"))


# ================================================================ the airfield's canopies and low wall
def canopy_top(u):
    return float(np.interp(u, CANOPY_U, CANOPY_H))


def build_gate():
    """The gate canopy with its posts, the low wall under its outer edge, slat screens, one closed bay and the dark floor."""
    metal = look("canopy_metal", uv=lambda p: (p[1] / CANOPY_TILE, p[0] / CANOPY_TILE))
    under, edge = look("canopy_metal", UNDER, metal[1]), look("canopy_metal")
    (u0, u1), thick = CANOPY_U, CANOPY_THICK
    (low, high), (v0, v1), gable = CANOPY_H, CANOPY_V, SOUTH["wall_a"][0] + 0.03
    section = [(u0, low - thick), (u1, high - thick), (u1, high), (u0, low)]
    yield profile("gate canopy", 1, (INTO_HALL, v1), section, [under, edge, metal, edge, edge])
    section[1:3] = [*section[1:2], (gable, high - thick), (gable, high), *section[2:3]]  # before the hall's gable, which stands farther back
    yield profile("gate canopy", 1, (v0, INTO_HALL - TOUCH), section, [under, under, edge, metal, metal, edge, edge])
    inside_canopy = canopy_top(POST_U) - thick / 2
    for v in POSTS:
        yield post("gate post", (POST_U, v), 0.15, foot(), inside_canopy)
    yield block("low wall", rectangle(LOW_WALL_U, LOW_WALL_V), foot(), LOW_WALL_TOP, look("concrete"))
    head = lambda u, _: canopy_top(SCREEN_U) - thick / 2 + 0.3 * (u - SCREEN_U)
    for v in SCREENS:
        slats = look("slat_brown", uv=lambda p, v=v: on_sheet("slats", (p[1] - v[0]) / 1.95, 0.2 + 0.6 * p[2] / 10))
        panel = rectangle((SCREEN_U - 0.03, SCREEN_U + 0.03), v)
        lean = lambda u, _: LOW_WALL_TOP - 0.05 + 0.3 * (u - SCREEN_U)
        yield block("slat screen", panel, lean, head, (slats, look("slat_brown"), look("slat_brown")))
    v0, v1 = CLOSED_BAY
    middle = (v0 + v1) / 2
    windows = [(a, b) for a, b in ((v0 + 0.15, middle - 0.08), (middle + 0.08, v1 - 0.15))]
    cells = [((-1, 0, 0), a, b, 2.2, 3.1, drawing("hall_glass", "bay dark", (a, b), (2.2, 3.1), 1)) for a, b in windows]
    lean = lambda u, _: LOW_WALL_TOP - 0.05 + 0.3 * (u - SCREEN_U)
    head = lambda u, _: canopy_top(SCREEN_U) - thick / 2 + 0.3 * (u - SCREEN_U)
    yield block("closed bay", rectangle((SCREEN_U - 0.03, SCREEN_U + 0.03), CLOSED_BAY), lean, head, look("wall_plain"), cells)
    edges = (LOW_WALL_U[1] + TOUCH, FRONT + 0.05)
    floor = lambda u, _: float(np.interp(u, edges, (0.22, 0.30)))
    area = rectangle(edges, (LOW_WALL_V[0] + 0.03, LOW_WALL_V[1] - 0.03))
    yield block("canopy floor", area, foot(), floor, look("dark_gap"))


def build_link_canopy():
    """The flat canopy between the terminal and the fabric hall."""
    (u0, u1), top, thick = LINK_U, LINK_TOP, CANOPY_THICK
    metal = look("canopy_metal", uv=lambda p: (p[1] / CANOPY_TILE, p[0] / CANOPY_TILE))
    edge = look("canopy_metal")
    section = [(u0, top - 0.1 - thick), (u1, top - thick), (u1, top), (u0, top - 0.1)]
    yield profile("link canopy", 1, LINK_V, section, [look("canopy_metal", UNDER, metal[1]), edge, metal, edge, edge])
    for u in (u0 + 0.15, u1 - 0.15):
        for v in (LINK_V[0] + 0.15, LINK_V[1] - 0.15):
            yield post("link post", (u, v), 0.15, foot(), top - 0.1 * (u1 - u) / (u1 - u0) - thick / 2)


# ================================================================ the pavilion and the road side
def pavilion_top(u):
    return float(np.interp(u, PAVILION_U, PAVILION_H))


def disc(u, v, height):
    """A round lamp's outline in a soffit, flush with it."""
    turns = 2 * math.pi * (np.arange(12) + 0.5) / 12
    return [(u + LAMP_RADIUS * math.cos(t), v + LAMP_RADIUS * math.sin(t), height(u + LAMP_RADIUS * math.cos(t))) for t in turns]


def lamps(shell, places, height):
    rings = [disc(u, v, height) for u, v in places]
    for ring in rings:
        shell.add(ring, look("green_glass"), DOWN)
    return rings


def build_pavilion():
    shell, soffit = Shell("pavilion"), lambda u: pavilion_top(u) - PAVILION_EDGE
    outline, body = rectangle(PAVILION_U, PAVILION_V), rectangle(BODY_U, BODY_V)
    shell.add([(u, v, pavilion_top(u)) for u, v in outline], look("roof_dark"), UP)
    for a, b in zip(outline, [*outline[1:], outline[0]]):
        out = (b[1] - a[1], a[0] - b[0])
        for low, high, what in ((PAVILION_EDGE, PAVILION_DARK, look("wall_plain")), (PAVILION_DARK, 0, look("roof_dark"))):
            wall(shell, (a, b), [pavilion_top(p[0]) - low for p in (a, b)], [pavilion_top(p[0]) - high for p in (a, b)], out, [], what)
    holes = [[(u, v, soffit(u)) for u, v in body], *lamps(shell, [(LAMP_U, v) for v in LAMPS], soffit)]
    shell.add([(u, v, soffit(u)) for u, v in outline], look("wall_plain", UNDER), DOWN, holes)
    deep, frame, (west, east) = foot(), look("pale"), BODY_U
    front = [(*FRONT_GLASS[:2], FRONT_GLASS[2], 99, drawing("green_glass", "front", FRONT_GLASS[:2], FRONT_GLASS[2:], 1))]
    front.append((-99, 99, -9, FRONT_GLASS[2], look("concrete")))
    doors = drawing("green_glass", "side", (DOOR_WEST, east), (LANDING_TOP, 5.13), 0)
    side = [(west, DOOR_WEST, -9, 99, lapped(0)), (DOOR_WEST, east, -9, 99, doors)]
    side.append((-99, 99, -9, LANDING_TOP - 0.02, look("concrete")))
    for a, b in zip(body, [*body[1:], body[0]]):
        out = (b[1] - a[1], a[0] - b[0])
        cells, base = (side, frame) if out[1] else (front, frame) if out[0] > 0 else ([], look("wall_plain"))
        wall(shell, (a, b), (deep, deep), (soffit(a[0]), soffit(b[0])), out, cells, base)
    shell.add([(u, v, deep) for u, v in body], look("dark_gap"), DOWN)
    yield shell.solid()


def build_door_canopies():
    """One over the doors on each side, with two posts and two lamps."""
    (u0, u1), (low, high) = DOOR_CANOPY_U, DOOR_CANOPY_H
    for turned in (False, True):
        across = (lambda v: MIRROR - v) if turned else (lambda v: v)
        v = sorted(map(across, DOOR_CANOPY_V))
        shell, outline = Shell("door canopy"), rectangle((u0, u1), v)
        for a, b in zip(outline, [*outline[1:], outline[0]]):
            wall(shell, (a, b), (low, low), (high, high), (b[1] - a[1], a[0] - b[0]), [], look("wall_plain"))
        holes = lamps(shell, [(u, across(w)) for u, w in DOOR_LAMPS], lambda _: low)
        shell.add(raised(outline, low), look("wall_plain", UNDER), DOWN, holes)
        shell.add(raised(outline, high), look("roof_dark"), UP)
        yield shell.solid()
        for u, w in DOOR_POSTS:
            yield post("door post", (u, across(w)), 0.15, foot(), (low + high) / 2, "wall_plain")


def build_landing():
    """The concrete landing with a ramp at each end. Inside the pavilion it sinks away."""
    shell, deep, (u0, u1), (v0, v1), top = Shell("landing"), foot(), LANDING_U, LANDING_V, LANDING_TOP
    stone, (r0, r1), (c0, c1) = look("concrete"), RAMP_ENDS, (FRAME_U + TOUCH, FRAME_V[0] - TOUCH)  # round the window wall's corner
    w0, w1 = RAMP_U
    pit = rectangle((max(BODY_U[0], u0) + 0.05, BODY_U[1] - 0.05), (BODY_V[0] + 0.05, BODY_V[1] - 0.05))
    tops = [
        field([(u0, v0), (u1, v0), (u1, v1), (w0, v1), (w0, DOOR_STEP), (c0, DOOR_STEP), (c0, c1), (u0, c1)], top, stone, [pit]),
        field(pit, -1.0, look("dark_gap")),
        field(rectangle(RAMP_U, (v1, r1)), lambda _, v: top * (r1 - v) / (r1 - v1), stone),
        field(rectangle(RAMP_U, (r0, v0)), lambda _, v: top * (v - r0) / (v0 - r0), stone),
    ]
    outline = [(w0, r0), (w1, r0), (w1, v0), (u1, v0), (u1, v1), (w1, v1), (w1, r1), (w0, r1), (w0, DOOR_STEP)]
    outline += [(c0, DOOR_STEP), (c0, c1), (u0, c1), (u0, v0), (w0, v0)]
    Terraces(shell, tops, [(outline, lambda *_: deep, stone, (), ())], lambda ends, low, high, out: wall(shell, ends, low, high, out, [], stone))
    yield shell.solid()


def build_wing_front():
    """The window wall north of the doors, 0.2 m before the wing's own wall, and the beam ends under its eave."""
    (v0, v1), (low, high) = FRAME_V, WING_GLASS
    frame, tone, road = look("pale"), look("wall_plain", WING_TONE), (1, 0, 0)
    cells = [(road, v0, v1, low, 9, frame), (road, *WING_DOOR[:2], -9, WING_DOOR[2], look("pale", 1.0))]
    cells += [(road, *v, low, high, drawing("green_glass", "wing", v, WING_GLASS, 1)) for v in WING_BAYS]
    over = (WING_DOOR[2] + 0.08, high)
    one_pane = (WING_DOOR[0], 2 * WING_DOOR[1] - WING_DOOR[0])  # the drawing's left half
    cells.append((road, *WING_DOOR[:2], *over, drawing("green_glass", "wing", one_pane, (over[0] - 2.2, high), 1)))
    lean = lambda u, _: 3.72 - 0.4 * (u - FRAME_U)
    yield block("window wall", rectangle((WALL_U - 0.05, FRAME_U), (v0, v1)), foot(), lean, tone, cells)
    for v in BEAMS:
        yield block("beam end", rectangle((FRAME_U + TOUCH, 14.0), (v - 0.1, v + 0.1)), 3.30, lambda u, _: eave_under(u, 0) - TOUCH, tone)


def build_shelter():
    """The bench shelter: a wall that turns one corner, and a flat roof on four posts."""
    tone, deep = look("wall_plain", WING_TONE), foot()
    outline = [(15.0, 18.65), (17.9, 18.65), (17.9, 12.1), (18.05, 12.1), (18.05, 18.8), (15.0, 18.8)]
    yield block("shelter wall", outline, deep, 2.45, tone)
    under = look("wall_plain", WING_TONE * UNDER)
    top = lambda u, _: 3.05 - 0.02 * (18.5 - u)
    yield block("shelter roof", rectangle((14.6, 18.5), (11.1, 19.3)), 2.85, top, (tone, look("roof_dark"), under))
    for u, v in SHELTER_POSTS:
        yield post("shelter post", (u, v), SHELTER_POST, foot(), 2.93, "wall_plain")


def build(broken):
    groups = (
        build_south_hall(), build_hung_canopy(broken == "rod"), build_north_hall(), build_low_roofs(), build_lean_tos(), build_gate(),
        build_link_canopy(), build_pavilion(), build_door_canopies(), build_landing(), build_wing_front(), build_shelter(),
    )  # fmt: skip
    solids = [solid for group in groups for solid in group]
    parts = {}
    for solid in solids:
        parts[solid.name] = parts.get(solid.name, 0) + len(solid.triangles)
        solid.points = [place(*p) for p in solid.points]
    print("PARTS, triangles", parts, "together", sum(parts.values()))
    return to_object("ksts terminal", solids, make_materials())


# ================================================================ measures: the brief's gates, on the file read back from disk
class Gates:
    def __init__(self, path):
        self.model = glb.Glb(path)
        self.report, self.probe, self.look = measure.Report(), measure.Probe(self.model), measure.Look(self.model)
        self.parts = measure.shells(self.model)

    def met(self, start, way):
        """The first face a ray meets: its place in u, v, h, its material and the hit itself."""
        hit = self.probe.hit(place(*start), way)
        return (hit[0] + ORIGIN, hit[1], hit) if hit else (np.full(3, -99.0), None, None)

    def down(self, u, v, start=30.0):
        return float(self.met((u, v, start), DOWN)[0][2])

    def runs(self, points, way, material):
        """How many separate stretches of a material rays from a row of points meet."""
        on = np.array([self.met(p, way)[1] == material for p in points])
        return int(np.count_nonzero(on[1:] & ~on[:-1]) + on[0])

    def shapes(self, material):
        """The size and middle of every shape that begins with a material, in u, v, h."""
        wanted = self.model.material_named(material)
        found = [self.model.corners[p["triangles"]].reshape(-1, 3) + ORIGIN for p in self.parts if self.model.material[p["triangles"][0]] == wanted]
        return [(np.ptp(c, axis=0), (c.min(0) + c.max(0)) / 2) for c in found]

    def heights(self, name, places, tolerance=0.10):
        for u, v, h in places:
            self.report.near(f"{name} at u {u}, v {v}", self.down(u, v), h, tolerance)

    def extent(self):
        p = self.model.corners.reshape(-1, 3) + ORIGIN
        for axis, got, low, high in zip("uvh", zip(p.min(0), p.max(0)), (-71.5, 8.85, SKIRT), (19.15, 71.4, SKYLIGHT_TOP)):
            self.report.near(f"3 {axis} from", got[0], low, 0.10)
            self.report.near(f"3 {axis} to", got[1], high, 0.10)
        self.report.at_least("13 nothing nearer the tower than v", p[:, 1].min(), 8.8)

    def halls(self):
        south = ((12, 7.06), (15, 8.05), (19.05, 9.37), (23, 8.08), (26, 7.10))
        self.heights("4 south hall", [(-45, v, h) for v, h in south])
        off = max(np.ptp([self.down(u, v) for u in (-65, -45, -25)]) for v, _ in south)
        self.report.at_most("4 south hall, difference along the ridge", off, 0.02)
        self.heights("5 north hall", [(u, 45, h) for u, h in ((-58, 7.77), (-54, 9.06), (-49.7, 10.82), (-44, 8.59), (-40, 7.31))])

    def low_roofs(self):
        self.heights("6 low roof", (
            (-30, 35, 5.05), (-45, 29, 5.03), (-23.8, 45, 6.42), (-12, 32, 5.37), (-12, 40, 4.72), (-12, 50.8, 3.87), (-12, 57, 5.0),
            (8, 34, 4.02), (3, 55, 4.31),
        ))  # fmt: skip
        self.heights("7 rim", ((-66.7, 50, 5.65), (-40, 63.4, 5.65), (13.9, 47, 4.10)))
        self.heights("8 gate canopy", ((-71.3, 45, 3.54), (-69, 45, 3.72), (-67.2, 45, 3.86)))
        self.heights("plant", [(sum(u) / 2, sum(v) / 2, h) for u, v, h in PLANT])
        self.heights("9 pavilion roof", ((19, 34, 5.58), (13, 34, 4.97)))
        for v in (42, MIRROR - 42):
            self.report.near(f"9 door canopy at v {v:.2f}", self.down(16, v), 3.33, 0.02)
        edge = [self.down(FRONT + 0.3, v) for v in np.arange(32, 63, 2)] + [self.down(u, NORTH_FACE - 0.3) for u in np.arange(-66, -25, 3)]
        edge += [self.down(u, NORTH_FACE - 0.3) for u in np.arange(-22, -2, 3)]
        self.report.at_least("12 lowest roof within 0.6 m of a rimmed face", min(edge), 5.59)
        faces = {  # a place on the outer face, and the way in
            "main block, airfield": ((FRONT, 50), (1, 0)), "main block, north": ((-40, NORTH_FACE), (0, -1)),
            "main block, tower": ((-63, 31.2), (0, 1)), "lane": ((-65.0, 29.5), (1, 0)),
            "ticket hall, tower": ((-12, 51.2), (0, 1)), "ticket hall, road": ((WING_WEST, 57), (-1, 0)),
            "ticket hall, north": ((-12, NORTH_FACE), (0, -1)),
        }  # fmt: skip
        for name, (at, way) in faces.items():
            outer, inner = (self.down(*(np.array(at) + d * np.array(way))) for d in (0.05, 0.55))
            self.report.near(f"12 fall of the rim's top over 0.5 m, {name}", outer - inner, 0.10 * 0.5 / 0.6, 0.005)

    def walls(self):
        got, material, _ = self.met((-90, 47, 0.8), (1, 0, 0))
        self.report.near("8 low wall, concrete, u", got[0] if material == "concrete" else -99, -71.3, 0.10)
        bay = {18.4: "hall_glass", 19.4: "hall_glass", 16.5: "slat_brown", 21: "slat_brown", 13: "wall_ribbed", 25: "wall_ribbed"}
        for v, wanted in bay.items():
            got, material, _ = self.met((-90, v, 5.0), (1, 0, 0))
            self.report.near(f"10 {wanted} at v {v}, u", got[0] if material == wanted else -99, -66.6, 0.02)
        louvre, beside = "slat_brown", "wall_ribbed"
        spots = [(-49.6, h, louvre) for h in (5.8, 8.0, 9.8)] + [(-49.6, 5.4, beside), (-50.3, 8.0, beside), (-48.0, 8.0, beside)]
        for u, h, wanted in spots:
            got, material, _ = self.met((u, 29, h), (0, 1, 0))
            self.report.near(f"10 north hall's tower-side gable, {wanted} at u {u}, h {h}, v", got[1] if material == wanted else -99, 31.45, 0.02)
        panes = [self.met((-45, 29, h), (0, -1, 0)) for h in np.arange(ROW_H[0] + 0.05, ROW_H[1], 0.02)]
        off = max(measure.farthest(self.look.base(hit), rgb(GLASS_HEAD)) if material == "hall_glass" else 255 for _, material, hit in panes)
        self.report.at_most("10 courtyard window row: farthest channel from the even dark glass, of 255", float(off), 3)

    def seams(self):
        """The seams' colour across one tile of each hall's roof: eight dark lines, plain roof between them."""
        along = np.arange(0.003, SEAM_TILE, 0.01)
        for name, places in (("south", [(-45 + s, 15) for s in along]), ("north", [(-44, 45 + s) for s in along])):
            tone = np.array([self.look.base(self.met((*p, 30), DOWN)[2])[1] for p in places])
            dark = tone < 0.6 * tone.max()
            lines = int(np.count_nonzero(dark & ~np.roll(dark, 1)))
            self.report.near(f"2 {name} hall's roof: dark seams in {SEAM_TILE} m", lines, SEAMS, 0)
            self.report.near(f"2 {name} hall's roof: a seam's light beside the sheet's", tone.min() / tone.max(), SEAM_DARK, 0.02)

    def counts(self):
        along = np.arange(31.0, 59.5, 0.05)
        near, report = self.report.near, self.report
        near("11 north hall's bays, airfield side", self.runs([(-64, v, 6.1) for v in along], (1, 0, 0), "hall_glass"), 12, 0)
        near("11 north hall's bays, road side", self.runs([(-36, v, 6.1) for v in along], (-1, 0, 0), "hall_glass"), 12, 0)
        near("11 windows on the tower side", self.runs([(u, 5, 5.8) for u in np.arange(-66, -23.5, 0.05)], (0, 1, 0), "slat_brown"), 7, 0)
        pale = self.shapes("pale")
        near("11 rods", sum(abs(s[0] - 0.05) < 1e-3 and 1.5 < s[1] < 2.3 for s, _ in pale), 14, 0)
        near("11 gate posts", sum(abs(s[0] - 0.15) < 1e-3 and abs(m[0] - POST_U) < 0.02 for s, m in pale), 9, 0)
        doors = [m for s, m in self.shapes("wall_plain") if abs(s[0] - 0.15) < 1e-3 and abs(s[1] - 0.15) < 1e-3]
        near("11 posts of the door canopies", len(doors), 4, 0)
        near("11 slat screens", sum(abs(s[0] - 0.06) < 0.01 for s, _ in self.shapes("slat_brown")), 6, 0)
        glass = self.model.material == self.model.material_named("skylight")
        west = (self.model.corners[glass].mean(1)[:, 0] + ORIGIN[0]) < sum(SKYLIGHT_U) / 2
        for side, on in (("airfield", west), ("road", ~west)):
            near(f"11 skylight panes, {side} side", int(on.sum()) / 2, PANES, 0)
        hits = [self.met((40, v, 2.0), (-1, 0, 0)) for v in np.arange(28.0, 40.55, 0.01)]
        light = np.array([h[1] == "green_glass" and measure.lightness(self.look.base(h[2])) > 50 for h in hits])
        near("11 posts in the pavilion's front", int(np.count_nonzero(light[1:] & ~light[:-1]) + light[0]), 18, 0)
        report.note("shapes of pale paint", len(pale))

    def night(self):
        for made in self.model.materials:
            glows = "emissiveTexture" in made or any(made.get("emissiveFactor", (0, 0, 0)))
            self.report.near(f"14 {made['name']}: glows", int(glows), int(made["name"] not in DARK_AT_NIGHT), 0)
        glow = lambda start, way: self.look.glow(self.met(start, way)[2])
        for name, start, way, wanted in (
            ("skylight", (-49.2, 45.2, 30), DOWN, SKYLIGHT_LIGHT), ("wing's window wall", (30, 45.8, 2.0), (-1, 0, 0), np.zeros(3)),
            ("south hall's windows, tower side", (-62.5, 5, 5.8), (0, 1, 0), np.zeros(3)),
            ("south hall's windows, courtyard side", (-45, 29, 5.8), (0, -1, 0), np.zeros(3)),
            ("dark bay", (-64, BAY_V + BAY_WIDE * (DARK_BAYS[0] + 0.5), 6.1), (1, 0, 0), np.zeros(3)),
            ("lamp in the eave", (LAMP_U, LAMPS[2], 1.0), UP, WARM),
        ):  # fmt: skip
            self.report.at_most(f"14 {name}: farthest channel from its glow", float(np.abs(glow(start, way) - wanted).max()), 0.02)

    def paint(self):
        for name, (_, rough, shine) in MATERIALS.items():
            made = self.model.materials[self.model.material_named(name)]
            paint = made["pbrMetallicRoughness"]
            specular = made.get("extensions", {}).get("KHR_materials_specular", {})
            found = specular.get("specularFactor", 1) * specular.get("specularColorFactor", (1, 1, 1))[0]
            right = abs(paint.get("roughnessFactor", 1) - rough) < 1e-3 and paint.get("metallicFactor", 1) == 0 and abs(found - shine) < 0.01
            self.report.near(f"{name}: roughness, metallic and reflection as in the brief", int(right), 1, 0)


LEVELS_LEFT = (  # material, and between which heights
    ("concrete", 0.34, 0.36),  # the landing inside the pavilion's walls: it passes under the glass and ends 0.05 m behind it
    ("concrete", 1.12, 1.14),  # the low wall's top runs on under the slat screens: no edge of it touches a face
    ("dark_gap", 0.20, 0.31),  # the floor behind the low wall, whose edge lies 0.25 m behind the wall's face
    ("wall_plain", 3.25, 3.90),  # beam ends and the eave over them, open to below
)


def measure_terminal(path, out):
    gates = Gates(path)
    report = gates.report
    measure.standard(report, gates.model, 150_000, megabytes=5, side=1024, images=5, materials=12)
    report.near("images", len(gates.model.images), 5, 0)
    report.near("materials", len(gates.model.materials), 12, 0)
    for check in (gates.extent, gates.halls, gates.low_roofs, gates.walls, gates.seams, gates.counts, gates.night, gates.paint):
        check()
    measure.hidden_levels(report, gates.model, LEVELS_LEFT)
    report.write(out)
    return report


# ================================================================ stills
def bearing(b):
    return views.turn_of(b, AXIS)


NOON, JULY, DECEMBER = (bearing(180), 50), (bearing(268), 43), (bearing(150), 25)
EYE, LENS = tuple(place(0, 0, 19.79)), {"exposure": -0.7}


def from_cab(b, down, view, aside=0.0):
    a = math.radians(bearing(b) - 90)
    eye = (EYE[0] + aside * math.cos(a), EYE[1] + aside * math.sin(a), EYE[2])
    return {"eye": eye, "yaw": bearing(b), "pitch": -down, "view": view, "size": (1600, 900), "light": NOON, **LENS}


def solved(eye, turn, focal, crop, size=(1920, 1080)):
    return {**views.photo(tuple(place(*eye)), *turn, focal, size, crop), **LENS}


def near(eye, target, light=NOON, view=60):
    return {"eye": tuple(place(*eye)), "target": tuple(place(*target)), "view": view, "size": (1500, 1000), "light": light, **LENS}


def across(b, distance, height, view, **more):
    lit = {"light": (bearing(225), 35), **LENS, **more}
    return {"eye": tuple(views.at(b, distance, height, AXIS)), "target": (0, 0, 5), "view": view, "size": (1600, 600), **lit}


DUSK, NIGHT = {"light": (bearing(290), 1)}, {"night": True, "exposure": 0}
OUTLINE = {"silhouette": True, "overcast": True, "alone": True}
VIEWS = {
    "01_cab_west": from_cab(283, 14, 60),
    "02_cab_north": from_cab(335, 16, 60),
    "03_cab_zoom_281": from_cab(281, 9, 15),
    "03_cab_zoom_281_aside": from_cab(281, 9, 15, 0.5),
    "03_cab_zoom_297": from_cab(297, 13, 15),
    "04_airfield": {**solved((-149.84, 71.40, 3.90), (1.90, 2.32, -1.25), 1704, (1150, 450, 1920, 710)), "light": JULY},
    "05_gable": {**solved((-156.60, 43.68, 3.05), (-3.83, 3.59, -1.75), 1862, (560, 480, 1540, 720)), "light": JULY},
    "06_newest": {**solved((-215.03, 44.44, 4.78), (2.93, -0.59, -0.26), 2859, (700, 390, 1800, 640)), "light": DECEMBER},
    "07_tower_side": {**solved((-213.70, -62.92, 3.92), (12.70, -0.10, 0.95), 2905, (0, 390, 560, 600)), "light": DECEMBER},
    "08_pavilion": {
        **solved((38.82, 56.70, 0.63), (214.33, 0.01, -0.23), 1638, (320, 440, 1920, 880), (1920, 1000)), **DUSK, "shift": (-0.029, 0.155),
    },
    "09_pavilion_close": {
        **solved((26.76, 58.81, 0.91), (230.95, 0.31, -0.16), 1905, (100, 200, 1920, 900), (1920, 1000)), **DUSK, "shift": (-0.038, 0.117),
    },
    "10_300m": across(247.6, 300, 5, 25),
    "11_cab_west_night": {**from_cab(283, 14, 60), **NIGHT},
    "11_cab_north_night": {**from_cab(335, 16, 60), **NIGHT},
    "11_300m_night": across(247.6, 300, 5, 25, **NIGHT),
    "11_pavilion_night": {**near((40, 58, 2), (16, 38, 2.5)), **NIGHT},
    "12_across_230": across(230, 1000, 10, 9),
    "12_across_290": across(290, 1000, 10, 9),
    "12_far_230": across(230, 3000, 10, 3, **OUTLINE),
    "12_far_290": across(290, 3000, 10, 3, **OUTLINE),
    "13_plan": {"eye": tuple(place(-26, 38, 300)), "yaw": 90, "pitch": -90, "flat": 105, "size": (1500, 1500), "light": NOON, **LENS},
    "14_close": near((-88, 8, 1.7), (-60, 24, 4), JULY),
    "c_front": near((-86, 44, 3), (-67, 44, 3), JULY),
    "c_gate": near((-80, 33, 3.2), (-68, 27, 2.6), JULY),
    "c_screens": near((-76, 53, 2.4), (-70, 59, 2.4), JULY),
    "c_north_west": near((-84, 76, 6), (-66, 62, 3), JULY),
    "c_lane": near((-14, 26, 14), (-32, 31, 5)),
    "c_skylight": near((-40, 22, 14), (-50, 31, 9)),
    "c_ticket": near((6, 26, 15), (-14, 46, 4)),
    "c_wing": near((6, 6, 14), (8, 24, 4)),
    "c_court": near((-8, 12, 3), (-24, 22, 3), (bearing(110), 35)),
    "c_road_north": near((26, 56, 3), (14, 44, 2.5), (bearing(60), 35)),
    "c_road_south": near((34, 10, 4), (14, 28, 2.5), (bearing(110), 35)),
    "c_doors": near((21, 49, 1.8), (15.5, 40.6, 2.4), (bearing(30), 25)),
    "c_north": near((-46, 92, 12), (-40, 62, 3), (bearing(300), 30)),
}  # fmt: skip


def render(path, out, wanted, samples):
    """The tower stands beside the terminal, except in the outlines."""
    views.clear_scene()
    views.load(path)
    mine = set(views.bpy.data.objects)
    views.load(REPO / "scenery" / "KSTS" / "tower.glb")
    for item in (o for o in views.bpy.data.objects if o not in mine and o.parent is None):
        item.location = item.location + views.Vector(place(0, 0, 0))
    others = [o for o in views.bpy.data.objects if o not in mine and o.type == "MESH"]
    views.ground()
    views.settings(samples)
    for name, view in VIEWS.items():
        if "all" in wanted or any(name.startswith(w) for w in wanted):
            for item in others:
                item.hide_render = view.get("alone", False)
            views.still(out / f"{name}.png", view, NOON)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--install", action="store_true")
    parser.add_argument("--views", default="")
    parser.add_argument("--samples", type=int, default=64)
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLB already in --out")
    parser.add_argument("--draft", action="store_true", help="end well though a measure fails, so that a builder sends the files back")
    parser.add_argument("--break", dest="broken", choices=("slope", "rod"), help="build it wrong on purpose, to see a gate fail")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    out = wanted.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    path = out / ENTRY["modelFile"]
    if wanted.broken == "slope":
        SOUTH["slope"] = 0.40
    if not wanted.no_build:
        views.clear_scene()
        glb.export([build(wanted.broken)], path)
        glb.slim(path, NO_IMAGE)
    report = measure_terminal(path, out / "terminal_measures.json")
    if wanted.views:
        render(path, out, wanted.views.split(","), wanted.samples)
    if wanted.install:
        if report.failed or wanted.broken:
            raise SystemExit("not installed: a measure failed, or it was built wrong on purpose")
        manifest.install(REPO / "scenery" / "KSTS", "KSTS", path, ENTRY, version=VERSION)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
