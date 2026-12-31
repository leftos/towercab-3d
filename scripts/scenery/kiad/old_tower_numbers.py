"""KIAD old control tower: every size, place, colour and light of the model, each with its source.

Metres in the model's own axes (old_tower.py). "brief" is docs/modelling/briefs/kiad-old-tower.md. L is lidar, M a photo with a solved
camera, D the obstacle file, S an estimate settled in the brief, "chosen" a choice made here.
"""

import numpy as np

# ---------------------------------------------------------------- where it stands
AXIS = 90.65  # bearing of +X (L)
LATITUDE, LONGITUDE = 38.951985, -77.447816  # the tower's axis (L, with the datum shift)
REPLACES = ["way/61120922"]

# ---------------------------------------------------------------- shaft: height and half size (L to 27, M above)
SHAFT = (
    (11.0, 4.55), (12, 4.38), (14, 4.20), (17, 3.98), (20, 3.76), (23, 3.55), (25, 3.43), (27, 3.35),
    (29, 3.30), (30, 3.32), (31, 3.42), (32, 3.62), (33, 3.98), (34, 4.42), (35.1, 4.80),
)  # fmt: skip
SHAFT_ROWS = (*np.arange(12, 24, 1.0), *np.arange(24, 34.6, 0.5), 34.95)  # its top is the foot of the dark gap
GAP_IN = 4.55  # half size of the dark gap over the shaft (chosen)
STONE_SHADE, STONE_FADE = 0.82, 1.5  # contact darkening of the shaft under the gallery, and how far down it fades out (chosen)

# ---------------------------------------------------------------- galleries: height, half size in u and in v, of the upper one (L, M)
UPPER = {
    "foot": (39.6, 11.1, 7.35), "wall": (41.4, 11.9, 8.1), "ledge 2": (41.65, 12.2, 8.4), "band": (41.7, 42.5, 12.0, 8.2),
    "ledge 1": (42.65, 12.5, 8.65), "lip": (42.8, 12.35, 8.55), "edge": (43.65, 12.2, 8.45), "roof": (44.0, 10.2, 6.6),
}  # fmt: skip
LOWER = {
    "foot": (35.1, 7.3, 11.1), "wall": (36.95, 8.15, 12.0), "ledge 2": (37.1, 8.45, 12.3), "band": (37.15, 38.05, 8.25, 12.1),
    "ledge 1": (38.2, 8.75, 12.65), "lip": (38.25, 8.6, 12.5), "edge": (39.1, 8.4, 12.2), "roof": (39.35, 6.6, 10.2),
}  # fmt: skip
LEDGE, PITCH = 0.12, 1.41  # thickness; a pane and its post (M)
# Which panes are louvres, counted anticlockwise: on the upper gallery's long sides as the photo of the south side shows them (M), chosen elsewhere.
LOUVRES_LONG, LOUVRES_SHORT, LOUVRES_DECK = (0, 1, 7, 8, 9), (7, 8, 9), (5, 6, 7)
CORE = 6.2  # half size of the dark block that carries the upper gallery on the lower one's roof (chosen)

# ---------------------------------------------------------------- small deck, cab, ball: height, half size (L, M)
DECK = ((44.0, 5.5), (44.85, 5.5), (45.5, 5.5), (45.5, 6.0), (45.6, 6.0), (45.63, 5.8), (46.3, 5.7))
STEM = ((46.3, 3.85), (47.4, 3.85), (47.4, 4.1), (47.55, 4.1))
CAB_FOOT, SILL, HEAD = (47.55, 3.80, 2.30), (48.5, 3.75, 2.30), (50.75, 4.35, 2.50)  # height, axis to a main side, half that side (M)
CAB_TOP = ((51.4, 4.9), (52.4, 4.9), (52.4, 5.25), (52.8, 5.1), (52.85, 4.3), (54.0, 2.25))  # M; L from the lip up
CAB_POST, POST_PROUD, POST_BEHIND = 0.15, 0.05, 0.04  # M; chosen
NECK, NECK_TOP, BALL, BALL_AT = 2.2, 55.2, 2.75, 57.1  # L, M
AROUND, BALL_ROWS = 48, 18
ROD_TOP, THIN, WHIP_TOP = 60.4, 0.08, 49.0  # D, brief, M
WHIPS = ((-3.4, -5.6), (-1.7, -5.6), (1.7, -5.6), (5.6, 0.0))  # M, S
LAMP_AT, LAMP_Z, LAMP_SIZE = 4.9, 53.3, 0.5  # brief

# ---------------------------------------------------------------- hat and podium
BAND_FOOT, BAND_TOP, STRIP_Z = (7.9, 9.4), (10.35, 9.8), (8.4, 9.8)  # M
HAT, HAT_EDGE, HAT_TOP = 11.4, 10.7, (11.0, 9.5)  # L
FLOOD_LAMP, FLOOD_OFF, FLOOD_S = (0.5, 0.3, 0.35), 0.9, tuple(0.94 * k for k in range(-5, 6))  # M
PODIUM_U, PODIUM_V, PODIUM_Z, PODIUM_HIGH = 18.6, (-18.6, 18.4), 7.75, 7.9  # L
RISE = (16.4, 15.1)  # the podium's roof climbs between these distances from the axis (L)
# The raised roof between the band and the wing: half width, height, where its middle ends before the glass roof (L; orchestrator's ruling).
LINK_U, LINK_TOP, LINK_END, LINK_FLOOR, LINK_FULL = 9.5, 8.75, 18.0, 7.90, 10.5  # the last two chosen: the gutter's floor; full width from this v on
FASCIA, GLASS_Z, GLASS_IN, WALL_IN = 6.9, 5.0, 1.2, 1.6  # M on the east block
PANE_LOW = 1.83  # chosen, as the terminal's

# ---------------------------------------------------------------- south wing (L)
WING_U, WING_END, WING_Z = 13.4, 44.35, 7.72  # its roof lies 3 cm under the podium's, which it runs into (chosen)
STRIP_U, STRIP_TOP, SKY_U, GUTTER_TOP = (9.7, 9.55, 5.5), 8.8, 4.5, 7.92
STRIP_START = LINK_TOP + 0.02  # the strips begin level with the raised roof and are at their height at the first tooth's foot (chosen)
PEAKS, VALLEY, PEAK, RISE_IN = (20.3, 26.4, 32.5, 38.6, 44.7), 8.0, 9.2, 1.6  # the long side falls over the other 4.5 m
SIDE_U, SIDE_ROOF, SIDE_TOP, SIDE_WALL = 16.8, 4.3, 4.7, 0.5
BEHIND = 0.65  # where a roof begins behind the outer face of its parapet (look guide, section 5)

# ---------------------------------------------------------------- lounge docks: u, v, roof (L)
INTO = 0.05  # how far a block runs into its neighbour (chosen)
SIDE_WEST, SIDE_EAST, SIDE_BLOCK_TOP = ((-31.0, -18.6), (-6.5, 6.4)), ((18.6, 30.8), (-6.0, 6.4)), 4.65
# The west block's outline, anticlockwise. Its parapet is lower on the wall that begins at the corner numbered WEST_LOWERED.
WEST = ((-45.0, -58.1), (-17.0, -58.1), (-17.0, -43.8), (-15.2, -41.8), (-15.2, -23.9), (-24.0, -23.9), (-24.0, -21.1), (-45.0, -21.1))
WEST_ROOF, WEST_TOP, WEST_LOW, WEST_LOWERED, PARAPET = 7.7, 8.3, 8.0, 3, 0.3
WINDOW_U, WINDOW_Z = (-43.7, -34.25), (3.75, 6.0)  # M
PANEL_WIDE, PANEL_STEP = 3.15, 0.75  # M
CANOPY_U, CANOPY_V, CANOPY_TOP, CANOPY_THICK, CANOPY_POST = (-45.0, -30.6), (-62.0, -58.1), 3.45, 0.2, 0.15  # L, M
DOCK_U, DOCK_V, DOCK_ROOF = (-15.2, 15.1), (-39.4, -23.9), 7.42
DOCKS = (-12.2, -6.1, 0.0, 6.1, 12.2)  # middles of the openings and of their awnings (L, M)
OPENING_WIDE, OPENING_Z, OPENING_BAR = 3.6, (2.5, 5.15), 0.77  # M; the last is how far its two bars stand from the middle
FRAME, FRAME_SIDE, FRAME_PROUD = 0.15, 0.35, 0.20  # head and foot, sides (M); the last chosen
AWNING_WIDE, AWNING_V, AWNING_TOP, AWNING_THICK = 4.4, -41.6, 6.1, 0.45  # L, M
LINK_V, LINK_ROOF, LINK_WEST = (-23.9, -18.6), 4.4, -24.0
BEHIND_U, BEHIND_V, BEHIND_TOP = (-35.0, -18.6), (-21.1, -15.2), 4.5  # the low block behind the west block
EAST_U, EAST_V, EAST_ROOF = (15.1, 30.5), (-34.65, -6.0), 8.62
EAST_LEDGE, EAST_LEDGE_AT = (7.4, 7.8), (31.9, -36.0)  # height; how far out in u and v
EAST_GLASS, EAST_GLASS_AT, EAST_GLASS_FROM = (5.05, 7.05), (30.5, -34.65), 15.4  # M
EAST_POST, EAST_POSTS_SOUTH, EAST_POST_EVERY = 0.12, (18.4, 21.9, 25.4, 28.9), 3.5  # width chosen; M
# The concrete wall of the east block from its lip down: height, v on the south side, u on the east side (L, M).
EAST_WALL = ((4.75, -35.05, 30.9), (3.9, -34.8, 30.65), (0.8, -35.8, 31.65))
EAST_WALL_FROM = 20.0  # M; west of it the wall under the lip is an upright one of panels
JOINT_WIDE, JOINT_TONE, UPRIGHT_JOINTS = 0.04, 0.91, 3.5  # with the tile's own faint joint in it, a joint is 0.88 of the wall's colour
# Plant on the roofs: outline and top.
WEST_BOXES = (
    (((-33.0, -30.0), (-25.8, -30.0), (-25.8, -27.2), (-33.0, -27.2)), 9.6), (((-33.0, -39.7), (-24.4, -39.7), (-24.4, -37.1), (-33.0, -37.1)), 9.25),
    (((-33.0, -51.9), (-24.4, -51.9), (-24.4, -49.3), (-33.0, -49.3)), 9.25), (((-39.7, -36.3), (-37.0, -36.3), (-37.0, -32.0), (-39.7, -32.0)), 9.1),
    (((-40.5, -51.9), (-38.0, -51.9), (-38.0, -47.9), (-35.8, -47.9), (-35.8, -44.9), (-40.7, -44.9), (-40.7, -47.9), (-40.5, -47.9)), 9.6),
)  # fmt: skip
EAST_BOXES = ((((23.4, -23.7), (25.4, -23.7), (25.4, -21.3), (23.4, -21.3)), 10.2),)
SKIRT, SKIRT_STEP = -5.0, 0.03  # undersides of blocks that overlap differ by one step or more: depth()

# ---------------------------------------------------------------- colours (brief, "Materials"), roughness, reflection
PAINTS = {
    "concrete": ("shaft_concrete", "#C9C5BC", 0.88, 1),
    "metal": ("gallery_metal", "#6A6D6E", 0.65, 1),
    "top": ("gallery_top", "#7F858A", 0.90, 1),
    "ball": ("ball_white", "#E4E5E3", 0.60, 1),
    "glass": ("dark_glass", "#1E3034", 0.15, 5.5),
    "band": ("band_glass", "#161C20", 0.15, 0.5),
    "panel": ("panel_grey", "#6A6D6E", 0.60, 1),
    "roof": ("low_roof", "#DAD6CB", 0.90, 1),
    "sky": ("skylight", "#7FA09C", 0.20, 2),
    "gap": ("dark_gap", "#3A3C3E", 0.90, 1),
    "lamp": ("obstruction_light", "#C4756F", 0.50, 1),
}
PALE, THIN_PAINT, SKY_BAR = "#B9BDBF", "#7F858A", "#C3C5C6"  # plant, before its tone (look guide's grey panel); whips and rod; glazing bars
GLASS_LOW, GLASS_HIGH = "#1A2A2E", "#22363B"  # the glass of podium and wing, at the foot and at the head of a pane
BAND_LOW, BAND_HIGH = "#14191C", "#181F23"  # the same for the bands, the cab, the west window and the east block
POST = "#5D5F60"  # posts of the bands: #6A6D6E at 0.75, linear (brief)
SLATS = "#535657", "#5D5F60"  # louvres: #6A6D6E at 0.6 and at 0.75 (brief)
TAN, PLANT, POST_TONE = 0.66, 0.66, 0.75  # tones, linear: of low_roof on decks, of the pale strip on plant, of the grey on posts (brief)
UNDER = 0.75  # of the paint, on undersides (brief)
BAR_SHINE = 0.1  # part of the glass's reflection that is left on painted bars (as at KRNO)

# ---------------------------------------------------------------- night, linear light (brief)
GREEN, GREEN_EVEN, GREEN_TOP = np.array([0.07, 0.13, 0.08]), 20.0, 0.7
GREEN_UNDER, GREEN_REACH = 0.25, (4.0, 8.0)  # even to 4 m from the shaft, gone at 8 m (the second chosen)
WARM, WARM_TOP = np.array([0.22, 0.154, 0.088]), 0.4
COOL, WINDOW_COOL, SKY_COOL = np.array([0.37, 0.40, 0.45]), 0.40, 0.12
COOL_ONE = np.array([0.82, 0.88, 1.0])  # look guide, section 7
NECK_LIGHT, SLOPE_LIGHT = np.array([0.10, 0.088, 0.080]), np.array([0.070, 0.063, 0.060])
NEUTRAL_DOCK = 0.22 * np.array([1.0, 0.84, 0.64])
RED_LIGHT = (1.0, 0.05, 0.02)
LIT, RUN, SILL_LIGHT = 0.6, (4, 10), 0.65  # part of the panes, length of a run (brief); light at the sill, of the head's (look guide)

# ---------------------------------------------------------------- images
TILE, STONE_WIDE, STONE_HIGH, JOINT_EVERY = 1024, 6.0, 12.0, 3.0  # pixels, metres
SHEET, GUTTER = (2048, 1024), 8
PICTURES = {  # wide, high in metres, pixels per metre
    "shaft light": (0.4, 23.95, 18), "panel": (6.3, 3.0, 120), "sky": (9.0, 4.66, 72), "ball": (2.16, 4.65, 64), "under": (24.0, 24.0, 10),
    "seams": (9.2, 2.35, 88), "dock dark": (3.6, 2.65, 64), "dock lit": (3.6, 2.65, 64), "low dark": (1.83, 1.9, 96), "low lit": (1.83, 1.9, 96),
    "window": (3.15, 2.25, 72), "cab": (2.4, 2.3, 64), "east dark": (3.5, 2.0, 72), "east lit": (3.5, 2.0, 72), "metal wall": (2.82, 1.9, 72),
    "pane": (1.41, 0.85, 128), "louvre": (1.41, 0.85, 128), "hat strip": (6.4, 1.4, 64), "fascia": (6.0, 0.9, 88),
    **{name: (0.5, 0.5, 64) for name in ("metal", "top", "plain panel", "pale", "gap", "thin", "black", "neck")},
}  # fmt: skip
SWATCHES = {
    "metal": "#6A6D6E",
    "top": "#7F858A",
    "plain panel": "#6A6D6E",
    "pale": PALE,
    "gap": "#3A3C3E",
    "thin": THIN_PAINT,
    "black": "#3A3C3E",
    "neck": "#6A6D6E",
}
