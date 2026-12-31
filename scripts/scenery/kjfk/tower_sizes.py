"""Sizes, places, colours and pictures of the KJFK control tower. The sources in the comments are those named in tower.py."""

import numpy as np

# ---------------------------------------------------------------- where it stands
AXIS = 150.7  # bearing of +X (O, A)
LATITUDE, LONGITUDE = 40.642518, -73.781309  # shaft axis (L), moved into WGS84 (dossier, "Datum")
EYE, OTHER_EYES = 89.9, (89.1, 90.9)  # above the model's ground (brief)
CAMERA = {"lat": LATITUDE, "lon": LONGITUDE, "height": 89.6, "heightAboveGround": EYE, "heading": 75}  # brief
REPLACES = ["way/284907735"]
SKIRT = -3.0  # brief
INTO = 0.04  # how far one closed shape runs into the next (chosen)
SUNK = -2.9  # foot of a part that stands inside another: clear of that one's underside

# ---------------------------------------------------------------- shaft and cab: height, A (axis to a main side), C (half that side)
SHAFT = 5.08  # half a side (L)
FOOT, HEAD, EAVE = (88.95, 4.45, 2.35), (91.3, 5.11, 2.70), (93.73, 5.80, 3.07)  # L and M; M; L
EAVE_IN, EAVE_DROP = (93.73, 5.55, 2.966), (92.95, 5.20, 2.80)  # 0.25 m thick (brief)
# The brief's deck is level at 92.72 m (L). Level, it lies 0.4 m behind the fascia and draws dashes through it, so it falls inward there.
RING_FOOT, RING_BAND, RING_TOP = (92.60, 4.15, 1.8), (95.0, 4.15, 1.8), (95.45, 4.15, 1.8)  # chosen; brief; L
CEILING, CEILING_IN, CEILING_RISE = 91.45, 0.62, 0.35  # S, the second 0.02 m over the brief's to stay clear of the test for hidden levels
RADOME = (
    (2.4, 95.45),
    (2.75, 96.4),
    (2.95, 97.2),
    (2.8, 97.26),
    (2.4, 97.35),
    (2.0, 97.50),
    (1.6, 97.61),
    (1.2, 97.68),
    (0.8, 97.73),
    (0.4, 97.78),
    (0, 97.80),
)  # L
RADOME_SIDES, BOWL_ROWS = 32, 2
BOWL_MIDWAY, BOWL_FOOT, BOWL_FULL = 0.45, 0.50, 96.4  # red light midway between two pairs of lamps, at the bowl's foot, and where it is full (brief)
COURSE, PAIR, PAIR_APART, SINGLE = 3.72, 71.15, 0.66, 87.8  # level joints of the shaft (M)
UPRIGHTS = (-2.9, -0.95, 0.95, 2.9)  # M
MIDDLE_BAR, CORNER_BAR, BAR_PROUD, BAR_BEHIND = 0.12, 0.18, 0.03, 0.07  # brief; the part of 0.10 m that stands outside chosen
OVER_BEHIND = 0.25  # how far behind the fascia the upper pieces of the posts stand: at 0.03 m they drew dots through it in the app (chosen)
FASCIA_JOINT = 0.1  # half the strip of a fascia that holds its joint at true width (chosen)
WHIP = 0.06  # brief
WHIPS = (  # u, v, top, white (M)
    (-5.6, 0.9, 97.5, 0), (-2.7, 5.5, 98.4, 0), (2.3, 5.75, 98.4, 0), (5.0, 4.1, 98.1, 0), (-5.2, 3.9, 97.7, 0),
    (-5.6, -1.3, 98.4, 1), (-5.8, 3.0, 97.5, 1), (4.6, -4.0, 98.5, 1), (2.5, -5.8, 96.3, 1), (2.7, -5.7, 97.9, 1),
)  # fmt: skip
LAMP_U, LAMP_V, LAMP_Z, LAMP_APART, LAMP_SIZE, LAMP_POST = 3.0, 2.8, 96.9, 0.6, 0.5, 0.08  # M

# ---------------------------------------------------------------- bulge and ramp floor, from the bottom up: height, f, cu, cv, end of the side arc
BULGE = (
    ((74.2, 12.6, 9.9, 9.75, 0.0), (74.95, 12.9, 10.1, 9.95, -0.4)), ((77.9, 13.8, 10.6, 10.9, -2.3), (78.6, 14.0, 10.75, 11.1, -2.4)),
    ((81.55, 14.4, 11.15, 11.75, -3.4), (82.2, 14.5, 11.3, 11.9, -3.5)), ((85.2, 14.6, 11.7, 12.4, -3.9), (85.85, 14.6, 11.85, 12.5, -3.9)),
)  # fmt: skip
RAMP = (((34.0, 14.4, 11.45, 12.15, -3.5), (34.75, 14.6, 11.6, 12.25, -3.7)), ((37.9, 15.05, 11.9, 13.0, -4.5), (38.6, 15.05, 12.05, 13.05, -4.5)))
SIDE_RADIUS = 27.5  # brief
BULGE_STOP, RAMP_STOP = 0.8, -0.8  # where the glass ends (M)
FRONT_PANES, SIDE_PANES, TAIL = 14, 6, 4  # M; M; pieces of a fin (chosen)
CORNERS, GLAZED = (TAIL + SIDE_PANES, TAIL + SIDE_PANES + FRONT_PANES), (TAIL, TAIL + 2 * SIDE_PANES + FRONT_PANES)  # places along a level's line
BAND_PROUD, BAR_WIDE, BAR_DEEP, POST_LEG = 0.05, 0.12, 0.10, 0.125  # brief; the last is half a corner post's 0.25 m
LEVEL_BARS = (0.65, 0.55)  # over the band below, under the band above (brief)
RAIL_THICK, RAIL_POST, RAIL_BACK = 0.08, 0.06, 0.25  # brief; the posts' chosen
BULGE_RAIL, RAMP_RAIL = 86.95, 39.7  # L
RADAR = (7.5, -5.0, 41.7, 3.4, 0.25, 0.15, -24.0)  # u, v, middle, length, height, post (M), and the way it stands on the photo of 2012 (chosen)
UNDER_JOINT = 1.9  # brief

# ---------------------------------------------------------------- rear block
REAR_TOP, REAR_FOOT, REAR_HALF = (85.85, -17.2), (77.95, -15.45), 5.12  # L; M; brief
REAR_BANDS = ((77.95, 78.65), (81.55, 82.2), (85.15, 85.85))  # M
REAR_JOINT, REAR_STEP, REAR_END_JOINT = -15.1, 1.83, 3.1  # M, evened out by at most 0.03 m; S
REAR_LOUVRE = (-15.2, -10.7, 4.85)  # from u to u, half its width (M; its frame chosen)
REAR_CELLS = ((-15.9, -13.2), (-12.9, -10.8))  # L
REAR_CELL_HALF = 4.2  # L
REAR_WHIPS, REAR_WHIP_TOP = ((-16.8, 4.8), (-9.5, 4.6)), 88.4  # L
REAR_BOX = (-9.2, 0.0, 88.3, 0.8, 0.5, 0.4)  # M

# ---------------------------------------------------------------- base building (L), and its walls (M)
UPPER_U, UPPER_V, BOW, BOW_FACETS = (-2.8, 19.5), 16.9, 1.4, 9
TERRACE_U = 25.6
UPPER_ROOF, TERRACE_ROOF, WING_ROOF, PLANT_ROOF = (14.15, 13.8), (9.9, 9.55), (6.8, 6.2), (5.3, 4.95)  # parapet and roof
WING_U, WING_V, WING_FRONT = (-13.1, 0.5), 18.5, -4.6  # the last is where the wings' deck ends at its own parapet
TROUGH, TROUGH_PARAPET = 4.7, 6.78  # behind that parapet, and round the wings' ends 0.02 m under it, so that no two edges fall on one line
PLANT_U, PLANT_V = 33.3, 6.6
UNIT = ((26.7, 29.8), (-4.0, 1.9), 7.0)
SHAFT_FOOT = ((-6.9, -SHAFT + INTO), (-5.1, 5.1), 15.45)
RAISED = ((-12.7, -6.88), (3.3, 6.4), 7.1)  # on both wings
ANNEXE = ((-17.0, -13.1 + INTO), (-17.0, -3.0), 3.8)
ROOF_BOX = ((3.0, 6.0), (12.0, 14.0), 15.35)
ROOF_LIGHT = ((12.0, 15.0), (-3.0, 3.0), 16.2)  # front edge, sides and top L; its length M
RECESS_U, RECESS_DEEP, RECESS_TOP, RECESS_FLOOR = -1.5, 5.0, 4.0, 0.3
COLUMNS, COLUMN_V, COLUMN_SIZE = (24.5, 17.5, 10.5, 3.5), 16.3, 0.9
BANDS = ((13.0, "pale"), (12.0, "dark"), (10.3, "glass"), (9.9, "dark"), (8.55, "pale"), (5.2, "dark"), (4.0, "pale"), (-9.0, "dark"))  # from
BAY = 1.85
LIT_BAYS = {"plus": (2, 3, 4, 5), "minus": (6, 7, 8), "front": (3, 4, 5, 6, 12, 13, 14), "rear plus": (1, 2, 3), "rear minus": ()}  # S, chosen
PLANT_LOUVRES, PLANT_LOUVRE_Z = ((-5.7, -0.7), (0.7, 5.7)), (0.6, 3.6)  # brief; places chosen
UPPER_RAIL, UPPER_RAIL_BACK, TERRACE_RAIL, TERRACE_RAIL_BACK = 14.9, 1.5, 10.65, 1.2  # L
ROWS_AT_GROUND = (0.0, 0.15, 0.30, 1.40)  # look guide, section 8

# ---------------------------------------------------------------- bridge
BRIDGE_U, BRIDGE_V, BRIDGE_FLAT, BRIDGE_ROOF, BRIDGE_EAVES = (-68.7, -6.9 + INTO), 2.65, 2.0, 13.7, 13.3  # O and L
BRIDGE_STEP = -34.5  # from here to the far end the roof is level with the eaves (L)
BRIDGE_ROWS = ((12.85, "pale"), (11.6, "dark"), (9.1, "glass"), (8.2, "dark"), (7.45, "pale"))  # M
END_BOX = ((-70.0, -62.5), 2.2, 15.95)  # L
BRIDGE_BAR = 1.5  # M
BRIDGE_RAIL, BRIDGE_RAIL_V = 14.4, 1.9  # M; chosen
BRIDGE_COLUMNS, CROSSHEAD = (-24, -36, -48, -60), (0.8, 4.6, 0.7)  # S

# ---------------------------------------------------------------- colours (brief, "Materials"), roughness, reflection
PAINTS = {
    "shaft": ("shaft_concrete", "#D1C8B5", 0.85, 1),
    "pale": ("pale_band", "#B9BDBF", 0.55, 1),
    "rear": ("rear_panel", "#BAB1A0", 0.60, 1),
    "fascia": ("cab_fascia", "#8F9498", 0.60, 1),
    "panel": ("dark_panel", "#888B8F", 0.60, 1),
    "matt": ("matt_top", "#BDB8AE", 0.90, 1),
    "cab": ("cab_glass", "#14191C", 0.10, 2),
    "bulge": ("bulge_glass", "#1E252A", 0.60, 0.3),
    "base": ("base_glass", "#1E3034", 0.60, 0.3),
    "radome": ("radome_white", "#E4E5E3", 0.85, 1),
    "dark": ("dark_gap", "#3A3C3E", 0.90, 1),
    "lamp": ("obstruction_light", "#C4756F", 0.50, 1),
}
PANELLED, SHEETED, BARRED = ("pale", "rear", "fascia", "panel"), ("cab", "bulge", "base", "radome", "dark"), ("bulge_glass", "base_glass")
CAB_HEAD, STEEL_PAINT = "#2A3338", "#B9BDBF"  # brief
REFLECTED = {
    "bulge": 5.0,
    "base": 5.0,
}  # colour of the reflection: with its strength of 0.3 a pane seen squarely has 1.5, one seen along it 0.3 (brief)
RED_LIGHT, CAB_LIGHT = (1.0, 0.05, 0.02), ((0.044, 0.041, 0.038), (0.030, 0.028, 0.026))  # brief; linear, as the next
COOL, NEUTRAL, BOWL_LIGHT = np.array((0.82, 0.88, 1.0)), np.array((1.0, 0.84, 0.64)), np.array((0.42, 0.012, 0.006))  # look guide, brief
BULGE_LIGHT, RAMP_LIGHT, BAND_LIGHT, BRIDGE_LIGHT = 0.45 * COOL, 0.40 * NEUTRAL, 0.40 * COOL, 0.45 * NEUTRAL  # brief
LIT_BULGE = range(CORNERS[0] - 3, CORNERS[0] + 5)  # panes of the middle storey, from the v negative corner (brief)
LIT_RAMP = range(CORNERS[1] - 3, CORNERS[1] + 3)  # round the v positive corner (brief)

# ---------------------------------------------------------------- images
TILE = (1024, 512)  # pixels, of 10.16 by 3.72 m
JOINT, STRONG_JOINT, JOINT_WIDE = 0.92, 0.88, 0.04  # of the wall's colour; metres (look guide: photo-sourced joints)
PANEL_TILE, PANEL_METRES, PANEL_JOINT = 256, 1.9, 0.03
SHEET, GUTTER = (2048, 1024), 12
LOUVRE_SLAT, BAR_ON_GLASS, BAR_SHINE = 0.20, 0.12, 0.10  # chosen; brief; what a drawn bar keeps of the glass's reflection (chosen)
PICTURES = {  # left, foot, width and height in pixels
    "pane a": (12, 12, 160, 288), "pane b": (196, 12, 160, 288), "pane c": (380, 12, 160, 288), "pane lit": (564, 12, 160, 288),
    "pane ramp": (748, 12, 160, 288), "cab": (932, 12, 64, 288), "bridge": (1020, 12, 604, 250), "bowl": (1648, 12, 256, 128),
    "white": (1648, 164, 32, 32), "steel": (1704, 164, 32, 32), "dark": (1760, 164, 32, 32), "bulge": (1816, 164, 32, 32), "base": (1872, 164, 32, 32),
    "band a": (12, 324, 186, 170), "band b": (222, 324, 186, 170), "band lit": (432, 324, 186, 170), "louvre": (642, 324, 500, 300),
    "under": (1166, 324, 288, 620), "roof light": (1480, 324, 320, 170),
}  # fmt: skip
SPOTS = {"cab": "dark", "bulge": "bulge", "base": "base", "radome": "white", "dark": "dark"}  # where a face without a picture reads the sheet
PLAIN = (0.5, 0.5)
SLIVER = 1e-5  # square metres
