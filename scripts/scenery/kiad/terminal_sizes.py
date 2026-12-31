"""The Main Terminal's sizes, paints and lights, each from docs/modelling/briefs/kiad-main-terminal.md ("brief").

L is lidar, M a photo with a solved camera, N the aerial photo, S chosen because no source shows it.
Axes: metres, Z up. u is +X along bearing 90.65, v is +Y along bearing 0.65, h is Z over the apron. Zero is the old tower's axis."""

from typing import NamedTuple

import numpy as np
from common.textures import rgb, to_linear

AXIS = 90.65  # bearing of +u (L)


# ---------------------------------------------------------------- the roof (brief, "The roof"; v and h)
END = 195.65  # L
TIPS = (53.15, 17.50), (118.65, 24.40)  # L: the lips' outer corners. A flat cap runs from each to the end of TOP beside it
TOP = (
    (53.60, 17.40), (53.68, 17.15), (54.0, 16.50), (54.5, 16.10), (55.0, 15.86), (55.5, 15.45), (56.5, 15.10), (57.5, 14.95), (58.5, 14.90),
    (59.5, 14.85), (61, 14.52), (63, 14.08), (65, 13.76), (67, 13.48), (69, 13.24), (71, 13.05), (73, 12.92), (75, 12.83), (77, 12.80),
    (79, 12.81), (81, 12.87), (83, 12.99), (85, 13.15), (87, 13.38), (89, 13.65), (91, 13.97), (93, 14.35), (95, 14.77), (97, 15.25),
    (99, 15.78), (101, 16.35), (103, 16.98), (105, 17.65), (107, 18.38), (109, 19.17), (111, 20.00), (112.5, 20.40), (113.5, 20.70),
    (114.5, 21.15), (115.5, 21.55), (116.5, 22.20), (117.5, 23.10), (117.95, 23.65), (118.05, 24.27),
)  # fmt: skip
NORTH_LIP = (  # the outside, from the underside up to the tip (M)
    (109, 18.5), (111, 19.25), (113, 20.05), (115, 20.85), (116, 21.25), (117, 21.75), (117.7, 22.25), (118.1, 22.7), (118.4, 23.25),
    (118.6, 23.85), TIPS[1],
)  # fmt: skip
SOUTH_LIP = (  # likewise, from the tip down (M)
    TIPS[0], (53.25, 17.0), (53.5, 16.4), (53.8, 15.95), (54.3, 15.5), (55, 15.15), (56, 14.85), (57, 14.64), (58, 14.44), (59, 14.25),
    (60, 14.05), (61, 13.87),
)  # fmt: skip
LIPS = 59.4, 111.1  # outside these the roof may leave the table by 0.10 m, inside by 0.05
THICK = 0.65  # M
CURB_U = 195.0  # L: from here to the end a curb stands on the roof
CURB = (  # its line; beyond both ends it goes on in the tips' caps (L)
    (54.1, 17.40), (54.25, 16.7), (54.75, 16.05), (55.75, 15.6), (57.25, 15.31), (59.25, 14.94), (61.25, 14.60), (63.25, 14.31), (65.25, 14.07),
    (67.25, 13.88), (69.25, 13.73), (72, 13.60), (76, 13.46), (80, 13.50), (84, 13.72), (88, 14.18), (92, 14.80), (96, 15.53), (100, 16.55),
    (104.75, 17.95), (106.75, 18.56), (108.75, 19.26), (110.75, 20.01), (112.75, 20.79), (114.75, 21.58), (116.75, 22.55), (117.25, 22.95),
    (117.6, 23.45), (117.65, 24.30),
)  # fmt: skip
STIFF = ((53.2, 1e-5), (55, 0.1), (58, 1), (61, 30), (110, 30), (112.5, 2), (116, 0.2), (118.6, 2e-5))  # what a bend costs, by v
JOINTS = (-97.5, 0.0, 97.5)  # N
SLOT_HALF, SLOT_ROUND = 1.0, 0.3  # L: half the width of a slot, and the radius of its outer corners
SLOTS = {  # inner end, full width from, outer end on top (L), outer end on the underside (M), and half the width at the inner end, inside the column
    1: (112.0, 113.9, 115.65, 116.0, 0.46),
    -1: (59.2, 58.0, 56.0, 55.4, 0.22),  # here the columns already taper to their back edge
}

# ---------------------------------------------------------------- columns, fins and glass
FLOOR = 4.75  # L
FIRST, BAY = -188.95, 12.19  # L
COLUMNS = [FIRST + BAY * k for k in range(32)]


class Side(NamedTuple):
    """One long side of the hall. out is 1 for the north and -1 for the south."""

    out: int
    foot: float  # the columns' back edge at the floor, and how it leans (M)
    lean: float
    head: float  # how high the back edge runs on, to within the shell
    face: tuple  # the outer face, height and v (M, L at the heads)
    fin: tuple  # the fin's upper line, the first point inside the shell (L)
    arch: tuple  # its lower line over the slot, from the top of the outer face to the slot's outer end (M)
    nose: tuple  # two corners inside the lip, then the end block's three free ones (L, M)
    bars: tuple  # level bars in the glass (M)


NORTH = Side(
    1, 104.4, (111.1 - 104.4) / (19.3 - FLOOR), 19.75,
    ((4.75, 109.9), (5.3, 109.9), (6.2, 109.95), (8, 110.3), (11, 111.15), (14, 111.95), (17, 112.75), (19.7, 113.5), (20.25, 113.65)),
    ((111.7, 20.0), (111.9, 20.4), (112.2, 21.6), (112.7, 22.3), (113.2, 22.85), (113.7, 23.25), (114.7, 23.95), (115.7, 24.35),
     (116.7, 24.57), (117.4, 24.62), (118.1, 24.6), (118.45, 24.55)),
    ((113.65, 20.25), (113.9, 20.8), (114.4, 21.25), (115.0, 21.5), (115.65, 21.6)),
    ((118.3, 23.75), (118.58, 24.0), (118.95, 24.0), (118.95, 24.55)), (7.6, 11.25, 15.05),
)  # fmt: skip
SOUTH = Side(
    -1, 64.0, (59.6 - 64.0) / (13.3 - FLOOR), 14.5,
    ((4.75, 59.9), (5.3, 59.9), (6.2, 59.85), (8, 59.4), (11, 58.6), (14.0, 57.8), (14.55, 57.65)),
    ((59.9, 14.5), (59.8, 14.9), (59.2, 15.7), (58.7, 16.25), (58.2, 16.7), (57.7, 17.05), (57.2, 17.3), (56.2, 17.6), (55.2, 17.72),
     (54.2, 17.74), (53.5, 17.65)),
    ((57.65, 14.55), (57.5, 14.9), (57.1, 15.25), (56.6, 15.35), (56.0, 15.2)),
    ((53.42, 16.85), (53.26, 17.1), (52.9, 17.1), (52.9, 17.65)), (7.6, 11.1),
)  # fmt: skip
SIDES = (NORTH, SOUTH)
HALF, FOOT_HALF, BACK_HALF = 0.5, 0.8, 0.25  # half widths of a column: from h 8 up, at the floor, at its back edge (M)
SAG = 0.6  # how far the glass curves in at mid-bay (M)
PANES, STRIPS = 6, 12  # panes and flat strips of glass in a bay
BAR = 0.12  # M
PROUD = {"upright": (0.065, 0.085), "level": (0.09, 0.06), "head": (0.115, 0.035)}  # before and behind the glass: apart, so that no two flicker
END_PANES = 19  # the end walls' uprights stand 2.13 m apart at the foot (M: 2.15)
END_BARS = (11.25, 15.05)  # M
DOOR_V, DOOR_HALF, DOOR_HEAD, DOOR_TOP = 109.6, 5.8, 7.1, 7.75  # the door fronts of the odd bays: glass up to the head, a dark band over it (M)
DOOR_PANES, DOOR_POST = 8, 0.10  # M
LAMP_OUT, LAMP_RADIUS = 2.0, 0.175  # M

# ---------------------------------------------------------------- base, corridor, terraces and roads (brief, L but where it says otherwise)
SKIRT = -6.5  # with terrain flattening off the ground at the south-west corner lies 5.6 m under that at the origin (seen in the app)
SOUTH_FACE, TERRACE, CORRIDOR_BACK = 44.4, 127.6, 57.0
MIDDLE, MIDDLE_FACE, MIDDLE_ROOF = 13.45, 44.45, 7.72  # the corridor's middle carries on the old tower's wing (its brief, "South wing")
JOINT_FACE = 44.351  # within u 11.0 of the middle this model ends 1 mm off that wing. A gap of 0.10 m showed as a pale line (seen in the app)
STRIP_U, STRIP_TOP, TEETH_U = (5.5, 9.55), 8.8, 4.5
GUTTER_FLOOR = 7.92  # between the glass teeth and the strips
STEP_U, STEP_V = (11.0, 11.5), 48.0  # the corridor's higher roof runs in to the first of these south of v 48, and to the second north of it (L)
CORRIDOR_ROOF = (
    (44.45, 9.3015),
    (45.4, 9.33),
    (47.0, 9.33),
    (48.0, 9.22),
    (50.0, 9.0),
    (57.0, 8.8),
)  # level as far as v 47 in the scan, which the brief's check 10 asks for too
TEETH = ((JOINT_FACE + 0.002, 8.942), (44.7, 9.2), (49.2, 8.0), (50.8, 9.2), (55.3, 8.0), (56.95, 8.0))
TEETH_CROSS = (44.7, 46.2, 47.7, 49.2, 50.0, 50.8, 52.3, 53.8, 55.3)  # where bars run across them
GLASS_SILL, GLASS_HEAD = 5.2, 8.4  # the corridor's south face
PANE = 1.75
SKYLIGHTS = (((47.5, 49.2), 9.50), ((50.4, 51.8), 9.25), ((52.6, 53.6), 9.00))
SKYLIGHT_RUNS = (12.6, 85.0), (92.4, 127.0)
SKYLIGHT_CUTS, SKYLIGHT_CUT = (18.3, 30.5, 42.7, 54.9, 67.05, 79.2, 103.6, 115.8), 1.9  # white strips in line with the columns, and their width
YARD, YARD_SHADE = 1.6, 0.60  # the real yard's height, and how much darker the airside base is below it
TURN_DOWN = 0.03  # level tops fall this much toward the outside within their last metre
HALL_FLOOR = ((63.9, 4.75), (66.4, 4.35), (102.0, 4.35), (104.5, 4.75))  # sinks behind the glass, or it shows through as dashes (look guide, 5)
HALL_END = 188.8  # inside the glass of the end walls
ROADS = (  # from the hall to the outer foot: v, h and the material of what follows. The kerbs rise a little at the parapets for the same reason
    (110.0, 4.75, "deck_concrete"), (115.9, 4.67, "deck_concrete"), (116.2, 4.50, "deck_concrete"), (133.0, 4.19, "deck_concrete"),
    (133.0, 4.35, "deck_concrete"), (134.05, 4.35, "deck_concrete"), (134.3, 4.40, "wall_concrete"),
    (134.3, 5.35, "wall_concrete"), (134.7, 5.35, "wall_concrete"),
    (134.7, 4.3, "road_wall"), (135.4, 1.35, "deck_concrete"), (140.0, 1.20, "deck_concrete"), (156.6, 0.90, "deck_concrete"),
    (156.6, 1.04, "deck_concrete"), (157.75, 1.04, "deck_concrete"), (158.0, 1.09, "wall_concrete"),
    (158.0, 2.05, "wall_concrete"), (158.4, 2.05, "wall_concrete"),
    (158.4, SKIRT, "wall_concrete"),
)  # fmt: skip
ROAD_FOOT = 135.4  # the foot of the wall under the departures deck. As far as here the end walls are darker below the yard's height
CANOPIES = (-146.4, -97.6, -48.8, 0.0, 48.8, 97.6, 146.4)
RAIL_V, RAIL_TOP, RAIL, RAIL_POST = 44.6, 5.85, 0.06, 3.0  # M
EAST_BLOCK = (195.70, 258.8), (60.4, 119.4)

# ---------------------------------------------------------------- materials and light (brief, "Materials" and "Night")
MATERIALS = {  # base colour, roughness, reflection
    "roof_white": ("#DEDDD7", 0.90, 1), "shell_paint": ("#E3E1DA", 0.80, 1), "column_concrete": ("#BDB8AE", 0.90, 1),
    "column_lit": ("#BDB8AE", 0.90, 1),
    "hall_glass": ("#FFFFFF", 0.15, 5.5), "end_glass": ("#FFDDDD", 0.60, 1),
    "frame_dark": ("#3A3C3E", 0.85, 1), "airside_grey": ("#6A6D6E", 0.60, 1),
    "low_glass": ("#FFFFFF", 0.20, 2), "deck_concrete": ("#B5B1A8", 0.90, 1), "wall_concrete": ("#BDB8AE", 0.88, 1),
    "soffit_lamp": ("#C3C5C6", 0.60, 1),
}  # fmt: skip
ROOF_TINT = to_linear(rgb("#DAD6CB")) / to_linear(rgb(MATERIALS["roof_white"][0]))  # the corridor's roof has the colour of the old tower's wing
TILED = ("column_concrete", "column_lit", "deck_concrete", "wall_concrete")
SHEETED = ("roof_white", "shell_paint", "hall_glass", "end_glass", "low_glass")
HALL_SILL, HALL_HEAD, LOW_GLASS, SKYLIGHT = rgb("#1E3034"), rgb("#2A3338"), rgb("#2B3138"), rgb("#7FA09C")
TEETH_BAR, TEETH_BAR_WIDE, TEETH_PANE = rgb("#C3C5C6"), 0.09, 1.5  # as on the old tower's wing, whose glass roof goes on here
NEUTRAL, COOL = np.array([1.0, 0.84, 0.64]), np.array([0.82, 0.88, 1.0])
HALL_LIGHT = np.array([0.49, 0.53, 0.60])  # at the head
HALL_SHARE = (4.75, 0.40), (11.0, 0.80), (19.2, 1.0)  # the share of it by height, alike in the north, the south and at the ends
SHELL_GLOW = np.array([1.0, 0.93, 0.78])  # times the shell's own colour and one of these levels
UNDER_LIGHT = ((56.0, 0.06), (59.4, 0.10), (61.0, 0.10), (110.5, 0.45), (111.2, 0.45), (113.0, 0.36))  # by v, on the underside
TIP_LIGHT = 0.015, 0.22  # at the southern and at the northern tip, along the lips' outsides
SHELL_OWN = to_linear(rgb(MATERIALS["shell_paint"][0]))
ROAD_WALL_TINT = to_linear(rgb(MATERIALS["wall_concrete"][0])) / SHELL_OWN  # that wall is lit, so it lies on the sheet in the shell's paint
CANOPY_TINT = to_linear(rgb("#8F9498")) / SHELL_OWN  # the canopies are lit from below, so they lie on the sheet too
ROAD_WHITE = np.array([0.92, 0.97, 1.0])
ROAD_WALL_LIGHT, CANOPY_LIGHT = 0.12 * to_linear(rgb(MATERIALS["wall_concrete"][0])) * ROAD_WHITE, 0.50 * ROAD_WHITE
GLOWS = {"column_lit": (0.10, 0.105, 0.11), "soffit_lamp": tuple(0.80 * NEUTRAL)}  # materials whose light is even, by factor
DOOR_LIGHT = np.array([1.0, 0.93, 0.80])
DOOR_LEVELS = (0.35, 0.50, 0.43, 0.45, 0.55, 0.40, 0.47, 0.45)  # one for each pane of a door front
CORRIDOR_LIGHT, SKYLIGHT_LIGHT = 0.30 * COOL, 0.12 * COOL
DARK_RUNS = 4, (3, 5)  # of the corridor's panes on each half: how many, and from how many panes to how many (S)
TILE = 6.8  # metres: two fields between level joints 3.4 m apart
JOINT, JOINT_WIDE = 0.92, 0.03
