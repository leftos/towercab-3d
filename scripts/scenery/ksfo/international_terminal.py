"""KSFO International Terminal: the 2000 main hall with its three-wave roof, offices, terrace and AirTrain slots.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    scripts/scenery/blender-job.ps1 scripts/scenery/ksfo/international_terminal.py --out .tmp/scenery/ksfo

    --out DIR      where the GLB, international-terminal_measures.json and any stills go
    --install      also copy the GLB into the mod folder and put its entry in manifest.json
    --views a,b    also render these stills, or "all"
    --samples N    render quality: few while shaping, 96 for stills that are judged

Every part is a closed block that butts against or sinks into its neighbours. The GLB is then
read back from disk and measured against the targets below.

Axes: metres, Z up, height 0 at the ground. +X is the dossier's u, bearing 162.8 (south), and +Y
its v, bearing 72.8 (east, the tower's side). The origin is the zero of that frame.

Every size is from docs/modelling/briefs/ksfo-international-terminal.md, which gives its source.
"""

import argparse
import math
import sys
from itertools import pairwise
from pathlib import Path

import bpy
import numpy as np

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, measure, textures, views
from common.mesh import Solid, ball, extrude, ground_shade, pillar, relief, to_object, tube
from common.textures import blank, blend, line, rgb, to_linear, to_srgb

# ---------------------------------------------------------------- where it stands
AXIS = 162.8  # bearing of +X
ENTRY = {
    "id": "international-terminal",
    "modelFile": "international-terminal.glb",
    "scale": 1,
    "position": {"lat": 37.61555, "lon": -122.38925, "height": 0, "rotation": AXIS},  # at rotation 0 CesiumJS points a model's +X north
    "replaces": [
        "relation/14273628",
        "way/1164607724",
        "way/1164607723",
        "way/1164338942",
        "way/1164338943",
        "way/1164338944",
        "way/1164338950",
        "relation/15731516",
        "relation/15731158",
        "relation/15730417",
        "relation/15730418",
        "relation/15731156",
        "relation/15731157",
        # Five bus shelters: they stand on the raised road, which the app does not draw, and lie on the ground without it.
        "way/1295095138",
        "way/1295095139",
        "way/1295095140",
        "way/1295095141",
        "way/1295095142",
    ],
}
SKIRT = -5.0
SEAM = 0.002  # blocks that stand on or against each other stay this far apart, so each is measured as its own shape
NORTH_CONNECTOR = True  # the walkway to Terminal 3: False drops it when it is gone

# ---------------------------------------------------------------- main roof
ROOF_V = (-57.0, 8.7)
ROOF_SPANS = [
    [(-131.5, 33.8), (-110, 36.5), (-90, 38.9), (-68, 40.1), (-50, 38.9), (-31, 35.8)],
    [(-31, 35.8), (-3.5, 38.8), (24, 35.8)],
    [(24, 35.8), (40, 38.7), (61, 40.1), (85, 38.7), (123.6, 33.8)],
]
ROOF_EDGE, ROOF_LINE = 0.6, 0.1  # white edge, and the dark line under it
TRUSS_LINES = (-48.5, -36.3, -24.1, -11.9, 0.3)
# The trellis beyond the glass at each end: from half a metre inside the tip to half a metre short of the glass,
# open slots stand between the truss lines, four to a gap (3.05 m apart, the brief's "every 3 m").
TRELLIS = ((-131.0, -112.5), (103.5, 123.1))
SLOT, SLOT_PITCH = 0.4, 12.2 / 4
SLOTS_V = [TRUSS_LINES[0] + SLOT_PITCH * (k - 2.5) for k in range(22)]
OVAL_LINES = TRUSS_LINES
OVAL_U, OVAL_MIDDLE, OVAL_HALF_LENGTH, OVAL_HALF_WIDTH, OVAL_RISE = (-30, 22), -4, 26, 4.9, 2.1

SOLAR_V, SOLAR_STRIP, SOLAR_PITCH, SOLAR_THICK = (-42.4, -30.2, -18.0, -5.8), 1.2, 1.8, 0.15
SOLAR_U = [(-110, -87), (-84, -62), (-57, -35), (27, 49), (53, 76), (78, 101)]
LANE_U, LANE_WIDE, LANE_RISE = [(-110, -35), (27, 101)], 1.2, 0.5  # the strip skylights, on the truss lines
LAMPS, LAMP_RADIUS, LAMP_RISE, LAMP_POST = [(-112, 8.4), (-112, -56.7)], 0.25, 1.2, 0.08
UNDER_GLOW, UNDER_FADE = 0.06, 8.0  # the hall's light on the underside, gone this far from the glass

# ---------------------------------------------------------------- trusses
CHORD, WEB, STRUT, CHORD_DROP = 0.45, 0.25, 0.15, 0.5  # diameters, and the upper chord's depth under the underside
LOWER_CHORD = [
    [(-131.5, 32.4), (-110, 31.9), (-86, 31.3), (-62, 31.3), (-46, 32.8), (-31, 34.6)],
    [(-31, 34.6), (-3.5, 31.8), (24, 34.6)],
    [(24, 34.6), (38, 32.8), (54, 31.3), (78, 31.3), (102, 31.9), (123.6, 32.4)],
]
TRUSS_COLUMNS = [(-86, -62), (54, 78)]
HINGES, HINGE_BALL = (-31.0, 24.0), 0.4  # the wings carry the centre truss here (the ball's size is S)
CASING, CASING_TOP, HEAD_STRUTS = 1.0, 29.0, 3.0  # radius and flat top; struts rise 3 m and one bay either side
NECK, NECK_TOP, COLLAR, COLLAR_HIGH, MAST = (0.65, 0.50), 30.6, 0.60, 0.25, (0.55, 0.25)  # radii, foot and top (cm0.jpg)
OUTER_V, ROOF_STRUT_V = TRUSS_LINES[0], -55

# ---------------------------------------------------------------- hall and offices
HALL_U, HALL_V = (-112.0, 103.0), (-45.0, 7.6)
OFFICE_FACE, OFFICE_ROOF, PARAPET, PARAPET_THICK = 38.4, 30.9, 31.4, 0.3
OFFICE_FIELDS = [(-105, -87), (-62, 55), (79, 97)]  # the grey field, the window strip and the recess under them share these ends
RECESS_TOP, BAND_TOP, FIELD_TOP, WINDOW, WINDOW_TOP = 19.9, 21.7, 27.0, 27.2, 29.2
RECESS_DEPTH, PANEL_DEPTH = 0.6, 0.15
RECESS_DARK = [(-58, -42), (-32, -18.5), (-17.5, -4), (8, 18.5), (19.5, 30)]  # a grey pier 1 m wide splits the last two runs
END_WINDOW, PANE = (11, 37), 1.5
CORE_SLOTS, CORE_SLOT_TOP, CORE_BARS, CORE_BAR = [(-74.3, -70.7), (62.7, 66.3)], 36.0, (22.6, 26.5, 30.4), 0.3
OFFICE_SOLAR_U, OFFICE_SOLAR_V = [(-106, -80), (-66, 58), (74, 98)], (21, 31)
UPRIGHT, UPRIGHT_PROUD, RAILS, RAIL, RAIL_PROUD = 0.25, 0.15, (34.1, 36.9), 0.15, 0.10
CORES_U, CORE_V, CORE_TOP = [(-78.15, -69.85), (61.85, 70.15)], (31.4, 45.4), 36.9
CORE_ROOF = 35.7  # inside the parapet, from the lidar
PLANT_U, PLANT_V, PLANT_TOP = [(-106, -86), (-62, -12), (5, 54), (77, 97)], (12, 19), 34.0
PLANT_LOW_U, PLANT_LOW_V, PLANT_LOW_TOP = [(-105, -92), (-56, -19), (11, 48), (84, 97)], (9.6, 12), 32.5
LIFT_U, LIFT_V, LIFT_TOP = [(-78, -70), (62, 70)], (24, 28), 35.6

# ---------------------------------------------------------------- terrace
TERRACE = [(-112, 75.5), (-108, 74.4), (-80, 63.3), (-60, 57.4), (-40, 53.5), (-20, 51.3), (-4, 50.8), (20, 52.0), (40, 54.9), (60, 59.5), (80, 65.9), (100, 74.4), (103, 75.5)]  # fmt: skip
DECK, DECK_EDGE, CREAM = 18.1, 0.25, 4.5  # top of the deck, how thick its edge is, and the pale strip along it
CREAM_COLOUR, DECK_SHADE = "#E4DFD2", 0.75
TERRACE_FOOT, TERRACE_GLASS, TERRACE_GLASS_TOP, TERRACE_LEDGE = 7.0, 8.5, 12.6, 15.2
TERRACE_GLASS_U, TERRACE_BAY, TERRACE_GLASS_DEPTH, SHADOW_DEPTH = (-104, 100), 3.0, 0.10, 2.0
YARD_U, YARD_DEPTH, FOOT_DEPTH = (-62, 52), 6.0, 1.0
YARD_FLOOR, YARD_FLOOR_SHADE = 0.30, 0.6  # hides the satellite picture's own roof edge, which lies bright in the shade
SHADOW_GLASS, SHADOW_SHADE = [(-24, -14), (6, 15)], 0.85
TERRACE_COLUMNS, COLUMN_RADIUS, COLUMN_BEHIND = [-57, -25, -5, 17, 31, 49], 0.5, 1.5
CORE_BOX_U, CORE_BOX_V, CORE_BOX_TOP = [(-87, -79), (-69, -61), (53, 61), (71, 79)], (40, 53.4), 21.8
LOW_BOX_U, LOW_BOX_V, LOW_BOX_TOP = [(-47, -40), (-8, 0), (32, 40)], (40, 45), 20.2

# ---------------------------------------------------------------- the two AirTrain slots
SLOT_TOP, TAB_TOP, GUIDEWAY_TOP, EAST_END_TOP = 19.0, 19.5, 19.7, 21.0
NORTH_SLOT = [(-135.5, -70.8), (-112, -70.8), (-112, 74), (-135.5, 74)]
SOUTH_SLOT = [(103, -68.8), (120.5, -68.8), (120.5, -55.8), (125.0, -55.8), (125.0, 74), (103, 74)]
TAB_U, TAB_V = (-143.8, -135.5), (-70.8, -63.9)
GUIDEWAYS = [((-134, -130), (-70.8, 74)), ((-115, -112), (-70.8, 74)), ((103, 107), (-68.8, 74)), ((123, 125), (-55.8, 74))]
STATION_ROOFS, STATION_TOP, STATION_THICK = [((-130, -115), (-62, 51)), ((107, 123), (-66, 51))], 25.7, 0.5
SCREENS, SCREEN_V = [(-129.5, -119), (108.5, 119)], (-45, 49.8)
# The third box stands 0.05 m proud of the station roof's end, so the two faces do not share a plane.
WHITE_BOXES, WHITE_BOX_TOP = [((-126.5, -119.5), (50, 55)), ((111, 118), (50, 55)), ((-128, -117), (-62.05, -57)), ((109.5, 120), (-67, -57))], 27.8  # fmt: skip
EAST_ENDS, EAST_END_V = [(-130, -115), (107, 123)], (55, 74)
CONNECTORS = [((-129.2, -118.7), (74, 135.0)), ((109.2, 119.0), (74, 115.8))]
CONNECTOR_FOOT, CONNECTOR_TOP, CONNECTOR_COLUMNS = 5.5, (11.5, 10.5), 12.0
LINK_WINDOW, LINK_HEAD, LINK_PANE = 1.5, 1.0, 1.5  # the connectors' window strip: height, distance under the roof, pane

# ---------------------------------------------------------------- west side
DEPARTURES = [(-112, -57.3), (-90.5, -59.2), (-75.4, -60.1), (-48, -61.7), (-5.7, -63.1), (37.4, -62.0), (64.3, -60.7), (80.4, -59.9), (103, -58.0)]  # fmt: skip
DEPARTURES_TOP, CANOPY_TOP, CANOPY_THICK, CANOPY_V = 13.3, 19.0, 0.3, (-54.5, -45)
GRID = (3.05, 1.22)  # panes of the hall's glass: two to a bay, and ten rows from the canopy to the top of the shield
SHIELD_U, SHIELD_TOP, SHIELD_PROUD = [(-106, -48), (30, 96)], 31.2, 0.15
LETTERS, LETTERS_U, LETTERS_FOOT, LETTERS_HIGH, LETTERS_PROUD = "SAN FRANCISCO INTERNATIONAL", (-42, 21), 26.4, 2.9, 0.15
LETTERS_SPACING = 1.16  # of the font's own

# ---------------------------------------------------------------- texture sheet
# One sheet for every textured material. Along it, 2048 pixels are 15 m: five wall panels, five terrace
# bays or ten office panes. Up it lie the strips below, each with its height in pixels and in metres.
SHEET, SHEET_METRES, GUTTER = 2048, 15.0, 12
STRIPS = {
    "white": (260, 2.7),  # plain; the white walls have a tile of their own
    "terrace": (400, 4.1),  # the glass band, sill to head; bay 5 is unlit
    "office": (200, 2.0),  # the window strip; panes 6 to 10 are unlit
    "hall": (160, 8.0),  # eight tones, sill to head; the last is unlit
    "core": (96, 3.6),
    "shadow": (48, 1.0),
    "dark": (32, 1.0),
    "grey": (32, 1.0),
    # Strips that neighbour each other have like colours: far away the renderer mixes them.
    "under": (48, 12.0),  # ribs of the roof's underside; the top edge lies at the glass
    "under_end": (16, 2.65),  # the same under a trellis; its left edge lies at the glass
    "louvre": (16, 2.65),
    "shield": (80, 1.22),
    "printed": (56, 1.22),
    "panes": (56, 1.22),  # one row of the hall's coated glass
    "shop": (72, 2.85),
    "cool": (48, 1.5),  # left half: windows of the connectors; right half: station screens
    "solar": (40, 5.0),
    "lane": (32, 5.0),
    "oval": (96, 5.0),
    "roof": (16, 1.0),
}
# What the roof carries is always seen at a shallow angle, so its strips are drawn at half the density: 30 m along.
ROOF_METRES = 30.0
RIB = 0.3  # ribs of the undersides and louvres of the trellis (S)
JOINT = (3.0, 1.35)  # white panels (g0.jpg)
# White walls have a tile that wraps both ways: four panels along and eight up. On the sheet, far away, the joints
# at a strip's edges mixed with the strips beside it and drew a dark grid.
WALL_TILE, WALL_ALONG, WALL_UP = 1024, 4, 8
WALL_COLOUR, WALL_JOINT, JOINT_WIDE = "#E6E6E1", 0.92, 0.03
WARM, NEUTRAL, COOL = np.array([1.0, 0.70, 0.40]), np.array([1.0, 0.84, 0.64]), np.array([0.82, 0.88, 1.0])
TERRACE_LIT, OFFICE_LIT = 0.85, 0.40
BOX_SHADE = 0.65  # grey walls of the plant boxes and the boxes by the cores

rng, tone_rng = np.random.default_rng(1628), np.random.default_rng(466)


# ================================================================ curves
class Spline:
    """A natural cubic spline: smooth through its points, and straight at both ends."""

    def __init__(self, points):
        self.x, self.y = (np.array(c, float) for c in zip(*points))
        n, gap, rise = len(points), np.diff(self.x), np.diff(self.y)
        a, b = np.eye(n), np.zeros(n)
        for i in range(1, n - 1):
            a[i, i - 1 : i + 2] = gap[i - 1], 2 * (gap[i - 1] + gap[i]), gap[i]
            b[i] = 6 * (rise[i] / gap[i] - rise[i - 1] / gap[i - 1])
        self.bend = np.linalg.solve(a, b)

    def _piece(self, x):
        i = min(max(int(np.searchsorted(self.x, x, "right")) - 1, 0), len(self.x) - 2)
        gap = self.x[i + 1] - self.x[i]
        return i, gap, (self.x[i + 1] - x) / gap, (x - self.x[i]) / gap

    def __call__(self, x):
        i, gap, s, t = self._piece(x)
        return s * self.y[i] + t * self.y[i + 1] + ((s**3 - s) * self.bend[i] + (t**3 - t) * self.bend[i + 1]) * gap**2 / 6

    def slope(self, x):
        i, gap, s, t = self._piece(x)
        return (self.y[i + 1] - self.y[i]) / gap + ((1 - 3 * s**2) * self.bend[i] + (3 * t**2 - 1) * self.bend[i + 1]) * gap / 6


ROOF_CURVES = [Spline(span) for span in ROOF_SPANS]


def roof(u):
    """Height of the main roof's top."""
    return next(curve for curve in ROOF_CURVES if u <= curve.x[-1] or curve is ROOF_CURVES[-1])(u)


def under_roof(u):
    return roof(u) - ROOF_EDGE - ROOF_LINE


# ================================================================ where the texture lies
def strip_t(name, part):
    """The place on the sheet of a point part way up a strip."""
    low = 0
    for key, (pixels, _) in STRIPS.items():
        if key == name:
            return (low + pixels * part) / SHEET
        low += pixels + GUTTER


SWATCH = {
    "white_panel": (0.5 / WALL_ALONG, 0.5 / WALL_UP),  # the middle of a panel of the wall tile
    "shield": (0.1, strip_t("shield", 0.4)),
    "grey_panel": (0.5, strip_t("grey", 0.5)),
    "dark_gap": (0.5, strip_t("dark", 0.5)),
    "coated_glass": (7.5 / 8, strip_t("hall", 0.5)),
    "clear_glass": (0.95, strip_t("office", 0.4)),
    "roof_white": (0.5, strip_t("roof", 0.5)),
    "solar": (0.51, strip_t("solar", 0.5)),
    "skylight": (0.51, strip_t("oval", 0.5)),
}
tones = {}


def tone(middle):
    """White walls differ from one stretch of three panels to the next, by 2 L* at most."""
    stretch = tuple(int(math.floor((c - start) / 9 + 1e-6)) for c, start in zip(middle, (HALL_U[1], OFFICE_FACE)))
    return tones.setdefault(stretch, 1 - 0.04 * tone_rng.random())


def white_s(p, out):
    """Joints every 3 m along a wall, counted from the south-east corner of the offices."""
    return (p[0] - HALL_U[1] if abs(out[1]) > abs(out[0]) else p[1] - OFFICE_FACE) / JOINT[0] / WALL_ALONG


def white_t(z, low, high, panels=None):
    """The place on the wall tile of a height on a white wall, which holds whole panels from low to high."""
    return (z - low) / (high - low) * (panels or max(round((high - low) / JOINT[1]), 1)) / WALL_UP


def block(name, outline, low, high, side, top=None, bottom=None, shade=1.0, top_shade=1.0):
    """A closed block with the panel joints of its material."""
    if side != "white_panel" or callable(high):
        return extrude(name, outline, low, high, side, top, bottom, shade=lambda *_: shade, swatch=SWATCH, top_shade=top_shade)
    foot = max(low, 0)
    points = []
    for a, b in zip(outline, outline[1:] + outline[:1]):
        axis = 0 if abs(b[0] - a[0]) > abs(b[1] - a[1]) else 1
        start, (first, last) = (HALL_U[1], OFFICE_FACE)[axis], sorted((a[axis], b[axis]))
        cuts = [start + 9 * k for k in range(-40, 40) if first + 1 < start + 9 * k < last - 1]
        points += [a, *((c, a[1]) if axis == 0 else (a[0], c) for c in (cuts if b[axis] > a[axis] else cuts[::-1]))]

    def uv(p, middle, out):
        if middle[2] < foot:
            return SWATCH[side]
        return white_s(p, out), white_t(p[2], foot, high)

    return extrude(name, points, low, high, side, top, bottom, (), uv, lambda p, middle, out: tone(middle) * shade, SWATCH, top_shade)


def box(name, u, v, low, high, side, top=None, bottom=None, **looks):
    return block(name, [(u[0], v[0]), (u[1], v[0]), (u[1], v[1]), (u[0], v[1])], low, high, side, top, bottom, **looks)


# ================================================================ hall and roof
def roof_stations(span):
    """Where the roof is cut along u. The trellis ends are cut finer, for their slots."""
    if span == 1:
        return np.linspace(-31, 24, 25)
    (tip, far), (near, last) = TRELLIS
    if span == 0:
        return [ROOF_SPANS[0][0][0], *np.linspace(tip, far, 6), *np.linspace(far, -31, 25)[1:]]
    return [*np.linspace(24, near, 25), *np.linspace(near, last, 6)[1:], ROOF_SPANS[2][-1][0]]


def build_roof():
    solid = Solid("roof")
    v0, v1 = ROOF_V
    glass = HALL_V[0]
    sparse = [v0, glass, v1]
    dense = sorted({*sparse, *(s + side * SLOT / 2 for s in SLOTS_V for side in (-1, 1))})
    slots = [(s - SLOT / 2, s + SLOT / 2) for s in SLOTS_V]
    white_uv = SWATCH["roof_white"]

    def under_uv(u, v, cell):
        """Ribs along v, and the hall's light fading away from the glass."""
        middle_u, middle_v = cell
        out = max(HALL_U[0] - middle_u, middle_u - HALL_U[1])
        beside = round(max(glass - middle_v, 0) / RIB) * RIB
        away = max(HALL_U[0] - u, u - HALL_U[1]) + beside
        if out > 0 and max(HALL_U[0] - middle_u, middle_u - HALL_U[1]) + beside < SHEET_METRES - 2:
            return away / SHEET_METRES, strip_t("under_end", 0.2 + 0.6 * ((v - middle_v) / SLOT_PITCH + 0.5))
        if out <= 0 and middle_v < glass:
            return u / SHEET_METRES, strip_t("under", (v - v0) / (glass - v0))
        return u / SHEET_METRES, strip_t("under", 0.05 + 0.2 * (v - v0) / (v1 - v0))

    for span, curve in enumerate(ROOF_CURVES):
        for a, b in pairwise(roof_stations(span)):
            tip = min(a - ROOF_SPANS[0][0][0], ROOF_SPANS[2][-1][0] - b) < 1e-6
            open_end = next((t for t in TRELLIS if t[0] - 1e-6 < a and b < t[1] + 1e-6), None)
            # Beside a trellis one edge of the piece carries its slots' corners and the other does not.
            lines = [dense if tip or open_end or any(abs(u - e) < 1e-6 for t in TRELLIS for e in t) else sparse for u in (a, b)]

            def lean(u, curve=curve):
                return np.array([-curve.slope(u), 0, 1]) / math.hypot(curve.slope(u), 1)

            for lo, hi in pairwise(dense if lines[0] is lines[1] is dense else sparse):
                if open_end and any(abs(lo - s[0]) < 1e-6 for s in slots):
                    for v, out in ((lo, 1), (hi, -1)):
                        wall = [(a, v, roof(a)), (b, v, roof(b)), (b, v, under_roof(b)), (a, v, under_roof(a))]
                        solid.face(wall, "roof_white", [white_uv] * 4, facing=(0, out, 0))
                    for u, end, out in ((a, open_end[0], 1), (b, open_end[1], -1)):
                        if abs(u - end) < 1e-6:
                            wall = [(u, lo, roof(u)), (u, hi, roof(u)), (u, hi, under_roof(u)), (u, lo, under_roof(u))]
                            solid.face(wall, "roof_white", [white_uv] * 4, facing=(out, 0, 0))
                    continue
                near, far = ([(u, v) for v in line if lo - 1e-6 < v < hi + 1e-6] for u, line in zip((a, b), lines))
                if len(near) == len(far):
                    pieces = [[near[0], far[0], far[1], near[1]]]
                else:
                    many, few = (near, far) if len(near) > len(far) else (far, near)
                    pieces = [[few[0], p, q] for p, q in pairwise(many)] + [[few[0], many[-1], few[1]]]
                middle = ((a + b) / 2, (lo + hi) / 2)
                louvred = open_end and lo > v0 + 1e-6 and hi < v1 - 1e-6
                for piece in pieces:
                    top, bottom = ([np.array([*p, h(p[0])]) for p in piece] for h in (roof, under_roof))
                    leans = [lean(p[0]) for p in piece]
                    if louvred:
                        uvs = [(u / ROOF_METRES, strip_t("louvre", 0.25 + 0.5 * (v - lo) / (hi - lo))) for u, v in piece]
                    else:
                        uvs = [white_uv] * len(piece)
                    solid.face(top, "roof_white", uvs, leans, facing=(0, 0, 1))
                    solid.face(bottom, "grey_panel", [under_uv(*p, middle) for p in piece], [-n for n in leans], facing=(0, 0, -1))
            for v, out in ((v0, -1), (v1, 1)):
                roof_edge(solid, (a, v), (b, v), (0, out, 0))
    for u, out in ((ROOF_SPANS[0][0][0], -1), (ROOF_SPANS[-1][-1][0], 1)):
        for lo, hi in pairwise(dense):
            roof_edge(solid, (u, lo), (u, hi), (out, 0, 0))
    return solid


def roof_edge(solid, a, b, out):
    for high, low, material in ((0, ROOF_EDGE, "roof_white"), (ROOF_EDGE, ROOF_EDGE + ROOF_LINE, "dark_gap")):
        solid.face(
            [(*a, roof(a[0]) - low), (*b, roof(b[0]) - low), (*b, roof(b[0]) - high), (*a, roof(a[0]) - high)],
            material,
            [SWATCH.get(material, (0.5, 0.5))] * 4,
            facing=out,
        )


def build_laid(name, u, v, rise, steps, top, side, top_uv):
    """A flat strip that follows the roof's curve, standing a little above it."""
    solid, sink = Solid(name), 0.05
    corner = lambda x, y, up: np.array([x, y, roof(x) + up])
    for a, b in pairwise(np.linspace(*u, steps + 1)):
        across = [(a, v[0]), (b, v[0]), (b, v[1]), (a, v[1])]
        solid.face([corner(*p, rise) for p in across], top, [top_uv(*p) for p in across], facing=(0, 0, 1))
        solid.face([corner(*p, -sink) for p in across], side, [SWATCH[side]] * 4, facing=(0, 0, -1))
        for y, out in zip(v, (-1, 1)):
            solid.face([corner(a, y, -sink), corner(b, y, -sink), corner(b, y, rise), corner(a, y, rise)], side, [SWATCH[side]] * 4, facing=(0, out, 0))  # fmt: skip
    for x, out in zip(u, (-1, 1)):
        solid.face([corner(x, v[0], -sink), corner(x, v[1], -sink), corner(x, v[1], rise), corner(x, v[0], rise)], side, [SWATCH[side]] * 4, facing=(out, 0, 0))  # fmt: skip
    return solid


def build_on_roof():
    """Solar strips, strip skylights and the two red lamps."""
    for u in SOLAR_U:
        for band in SOLAR_V:
            for k in range(-2, 3):
                v = band + SOLAR_PITCH * k + np.array([-0.5, 0.5]) * SOLAR_STRIP
                uv = lambda x, y, low=v[0]: (x / ROOF_METRES, strip_t("solar", 0.35 + 0.3 * (y - low) / SOLAR_STRIP))
                yield build_laid("solar", u, v, SOLAR_THICK, 6, "solar", "solar", uv)
    for u in LANE_U:
        for middle in TRUSS_LINES:
            v = middle + np.array([-0.5, 0.5]) * LANE_WIDE
            uv = lambda x, y, low=v[0]: (x / ROOF_METRES, strip_t("lane", 0.3 + 0.4 * (y - low) / LANE_WIDE))
            yield build_laid("strip skylight", u, v, LANE_RISE, 20, "skylight", "roof_white", uv)
    for u, v in LAMPS:
        yield pillar("lamp post", u, v, LAMP_POST / 2, roof(u) - 0.1, roof(u) + LAMP_RISE - LAMP_RADIUS / 2, "white_steel", 6)
        yield ball("lamp", (u, v, roof(u) + LAMP_RISE), LAMP_RADIUS, "obstruction_light")


def build_oval(line):
    """One pointed skylight: a ridge with two flat sides, sunk a little into the roof."""
    solid, sink = Solid("oval"), 0.3

    def section(u):
        part = max(1 - ((u - OVAL_MIDDLE) / OVAL_HALF_LENGTH) ** 2, 0)
        wide, h = OVAL_HALF_WIDTH * part, roof(u)
        return [np.array(p) for p in ((u, line - wide, h), (u, line, h + OVAL_RISE * part), (u, line + wide, h), (u, line + wide, h - sink), (u, line - wide, h - sink))]  # fmt: skip

    for a, b in pairwise(np.linspace(*OVAL_U, 27)):
        p, q = section(a), section(b)
        for i, facing in enumerate(((0, -1, 2), (0, 1, 2), (0, 1, 0), (0, 0, -1), (0, -1, 0))):
            j = (i + 1) % 5
            corner = [p[i], q[i], q[j], p[j]]
            uvs = [(c[0] / ROOF_METRES, strip_t("oval", 1 - abs(c[1] - line) / 5.0)) for c in corner]
            solid.face(corner, "skylight", uvs if i < 2 else [SWATCH["skylight"]] * 4, facing=facing)
    return solid


def bay_lines(low, high):
    """The 6.1 m grid the hall is built on, with one line at u -3.5."""
    return [-3.5 + 6.1 * k for k in range(-20, 21) if low < -3.5 + 6.1 * k < high]


def build_hall():
    """The great hall's walls. Its top is buried in the roof."""
    solid = Solid("hall")
    v0, v1 = HALL_V
    low = DEPARTURES_TOP + SEAM
    shop = (DEPARTURES_TOP + CANOPY_TOP) / 2
    rows = [low, shop, *(CANOPY_TOP + GRID[1] * k for k in range(19))]
    behind_offices = rows[2 + 8]  # the east wall's glass starts here, just below the office roof

    def buried(u):
        return roof(u) - ROOF_EDGE / 2

    # Cut the walls at every bay, at the dips, where the west glass changes, and where the roof crosses a row of panes.
    across = {*HALL_U, *bay_lines(*HALL_U), -31.0, 24.0, *SHIELD_U[0], *SHIELD_U[1]}
    fine = np.linspace(*HALL_U, 4301)
    for row in rows[3:]:
        above = np.array([buried(u) > row for u in fine])
        for i in np.flatnonzero(above[1:] != above[:-1]):
            a, b = fine[i], fine[i + 1]
            for _ in range(50):
                a, b = ((a + b) / 2, b) if (buried((a + b) / 2) > row) == above[i] else (a, (a + b) / 2)
            across.add(a)
    across = sorted(across)

    def heights(u, first, last):
        """The rows between two heights on the upright line at u, up to the roof."""
        return [z for z in rows if first - 1e-6 < z < min(last, buried(u) - 1e-6) + 1e-6] + ([buried(u)] if last > buried(u) else [])

    def glass(middle, z):
        if z < CANOPY_TOP:
            return "clear_glass", "shop", low if z < shop else shop, shop - low
        z0 = CANOPY_TOP + GRID[1] * math.floor((z - CANOPY_TOP) / GRID[1])
        centre = SHIELD_U[0][1] < middle < SHIELD_U[1][0] and z < SHIELD_TOP
        return ("printed_glass", "printed", z0, GRID[1]) if centre else ("coated_glass", "panes", z0, GRID[1])

    def paned(corner, along, middle, z, out):
        """One piece of a glass wall, inside one row of panes."""
        material, strip, z0, high = glass(middle, z)
        solid.face(corner, material, [(along(p) / (5 * GRID[0]), strip_t(strip, (p[2] - z0) / high)) for p in corner], facing=out)

    for a, b in pairwise(across):
        middle = (a + b) / 2
        for z0, z1 in pairwise(rows):
            tops = [min(max(buried(u), z0), z1) for u in (a, b)]
            if max(tops) - z0 > 1e-4:
                corner = [np.array(p) for p in ((a, v0, z0), (b, v0, z0), (b, v0, tops[1]), (a, v0, tops[0]))]
                paned(corner, lambda p: p[0] + 3.5, middle, (z0 + z1) / 2, (0, -1, 0))
        # The east wall: hidden below the office roof, one tone of glass to a bay above it.
        s = (3 * math.floor((middle + 3.5) / 6.1) % 7 + 0.5) / 8
        tone_uv = lambda p, s=s: (s, strip_t("hall", (p[2] - OFFICE_ROOF) / (under_roof(p[0]) - OFFICE_ROOF)))
        dark_uv = lambda p: SWATCH["dark_gap"]
        for first, last, material, uv in (
            (low, CANOPY_TOP, "dark_gap", dark_uv),
            (CANOPY_TOP, behind_offices, "dark_gap", dark_uv),
            (behind_offices, 99, "coated_glass", tone_uv),
        ):
            sides = []
            for u in (a, b):
                line = heights(u, first, last)
                sides.append([(u, v1, z) for z in (line if u in HALL_U else (line[0], line[-1]))])
            solid.strip(*sides, material, (0, 1, 0), uv)
        for z, up in (((buried(a), buried(b)), 1), ((low, low), -1)):
            lid = [(a, v0, z[0]), (b, v0, z[1]), (b, v1, z[1]), (a, v1, z[0])]
            solid.face(lid, "dark_gap", [SWATCH["dark_gap"]] * 4, facing=(0, 0, up))
    for u, out in ((HALL_U[0], -1), (HALL_U[1], 1)):
        for z0, z1 in pairwise(heights(u, low, 99)):
            corner = [np.array(p) for p in ((u, v0, z0), (u, v1, z0), (u, v1, z1), (u, v0, z1))]
            if z1 < CANOPY_TOP + 1e-6:
                solid.face(corner, "dark_gap", [SWATCH["dark_gap"]] * 4, facing=(out, 0, 0))
            else:
                paned(corner, lambda p: p[1] - v0, 1e3, (z0 + z1) / 2, (out, 0, 0))
    return solid


def build_glass_frame():
    """The uprights and level rails on the glass strip under the roof's east edge. Their ends are buried."""
    face = HALL_V[1]
    for u in bay_lines(*HALL_U):
        yield box("upright", (u - UPRIGHT / 2, u + UPRIGHT / 2), (face - 0.1, face + UPRIGHT_PROUD), OFFICE_ROOF - 0.05, roof(u) - ROOF_EDGE / 3, "white_steel")  # fmt: skip
    steps = np.linspace(HALL_U[0] + 0.05, HALL_U[1] - 0.05, 2151)
    for height in RAILS:
        clear = np.array([False, *(under_roof(u) > height - RAIL for u in steps), False])
        turns = np.flatnonzero(clear[1:] != clear[:-1])  # where the rail comes out of the roof, and goes back in
        for a, b in zip(steps[turns[::2]], steps[turns[1::2] - 1]):
            yield box("rail", (a, b), (face - 0.05, face + RAIL_PROUD), height - RAIL / 2, height + RAIL / 2, "white_steel")


# ================================================================ east side
def runs(count, lit, lit_run, dark_run):
    """Which of a row of panes are lit, in runs, so that about the given part of them is."""
    while True:
        row, on = [], bool(rng.random() < lit)
        while len(row) < count:
            row += [on] * int(rng.integers(*(lit_run if on else dark_run), endpoint=True))
            on = not on
        if abs(sum(row[:count]) / count - lit) < max(0.03, 1 / count):
            return row[:count]


def pane_uv(strip, across, high, pane, low, top):
    """One pane of a strip that holds across panes, on a cell between two heights."""
    return lambda p, side: ((pane + side) / across, strip_t(strip, (p[2] - low) / (top - low) * high))


def within(x, ranges):
    return next((r for r in ranges if r[0] < x < r[1]), None)


def white(middle, low, high, panels, out):
    """A white cell inside a band that is so many panels high."""
    t = tone(middle)
    contact = lambda p: t * (0.86 if abs(p[2] - DECK) < 0.1 else 1.0)  # soft darkening where a wall meets the deck
    return 0.0, "white_panel", lambda p, side: (white_s(p, out), white_t(p[2], low, high, panels)), contact


def plain(depth, material, tone=1.0):
    return depth, material, lambda p, side: SWATCH[material], lambda p: tone


def build_offices():
    u, v = HALL_U, (HALL_V[1] + SEAM, OFFICE_FACE)
    foot = DECK + SEAM
    bands = [(foot, RECESS_TOP, 1), (RECESS_TOP, BAND_TOP, 1), (BAND_TOP, FIELD_TOP, 4), (FIELD_TOP, WINDOW_TOP, 2), (WINDOW_TOP, PARAPET, 2)]  # fmt: skip
    levels = [foot, RECESS_TOP, BAND_TOP, FIELD_TOP, WINDOW, WINDOW_TOP, OFFICE_ROOF, PARAPET]

    # Cuts along the east face, and the panes in it.
    cuts = {*u, *(end for run in RECESS_DARK for end in run)}
    for a, b in OFFICE_FIELDS:
        cuts |= {a + PANE * k for k in range(round((b - a) / PANE) + 1)}
    cuts |= {u[1] - 3 * k for k in range(1, 72) if not within(u[1] - 3 * k, OFFICE_FIELDS)}
    ends = [v[0], *np.linspace(*END_WINDOW, 18)]
    panes = {}
    for key, count in (*((f, round((f[1] - f[0]) / PANE)) for f in OFFICE_FIELDS), (u[0], 17), (u[1], 17)):
        panes[key] = [int(rng.integers(5)) + (0 if on else 5) for on in runs(count, OFFICE_LIT, (3, 8), (4, 12))]

    def look(middle):
        x, y, z = middle
        low, high, panels = next(b for b in bands if b[0] < z < b[1])
        east, end = y > v[1] - 1e-6, x > u[1] - 1e-6 or x < u[0] + 1e-6
        out = (0, 1, 0) if east or not end else (1, 0, 0)
        if not east and not end and z > OFFICE_ROOF:
            return None
        if end and WINDOW < z < WINDOW_TOP and END_WINDOW[0] < y < END_WINDOW[1]:
            pane = panes[x][int((y - END_WINDOW[0]) / (END_WINDOW[1] - END_WINDOW[0]) * 17)]
            return PANEL_DEPTH, "clear_glass", pane_uv("office", 10, 1, pane, WINDOW, WINDOW_TOP), lambda p: 1.0
        field = within(x, OFFICE_FIELDS) if east else None
        if field and z < RECESS_TOP:
            return plain(RECESS_DEPTH, "dark_gap" if within(x, RECESS_DARK) else "grey_panel")
        if field and BAND_TOP < z < FIELD_TOP:
            return plain(PANEL_DEPTH, "grey_panel")
        if field and WINDOW < z < WINDOW_TOP:
            pane = panes[field][int((x - field[0]) / PANE)]
            if abs((x - field[0]) / PANE % 1 - 0.5) > 1e-3:  # the recess cuts this pane in two
                left = field[0] + PANE * int((x - field[0]) / PANE)
                uv = lambda p, side: ((pane + (p[0] - left) / PANE) / 10, strip_t("office", (p[2] - WINDOW) / (WINDOW_TOP - WINDOW)))
                return PANEL_DEPTH, "clear_glass", uv, lambda p: 1.0
            return PANEL_DEPTH, "clear_glass", pane_uv("office", 10, 1, pane, WINDOW, WINDOW_TOP), lambda p: 1.0
        return white(middle, low, high, panels, out)

    solid, t = Solid("offices"), PARAPET_THICK
    path = [(u[1], y) for y in ends] + [(x, v[1]) for x in sorted(cuts, reverse=True)] + [(u[0], y) for y in ends[::-1]]
    path += [(u[0] + t, v[0]), (u[1] - t, v[0])]
    bottom, _ = relief(solid, path, levels, look, SWATCH)
    solid.flat(bottom, lambda x, y: foot, "dark_gap", up=False, uv=lambda p: SWATCH["dark_gap"])
    # The parapet runs round three sides; the fourth meets the hall's glass.
    inner = [(u[1] - t, v[0]), (u[1] - t, v[1] - t), (u[0] + t, v[1] - t), (u[0] + t, v[0])]
    solid.flat(path[:-2] + inner[::-1], lambda x, y: PARAPET, "white_panel", uv=lambda p: SWATCH["white_panel"])
    solid.flat(inner, lambda x, y: OFFICE_ROOF, "roof_white", uv=lambda p: SWATCH["roof_white"])
    for a, b in pairwise(inner):
        middle = (np.array(inner[0]) + inner[2]) / 2 - (np.array(a) + b) / 2
        solid.face([(*a, OFFICE_ROOF), (*b, OFFICE_ROOF), (*b, PARAPET), (*a, PARAPET)], "white_panel", [SWATCH["white_panel"]] * 4, facing=(*middle, 0))  # fmt: skip
    for a, b in ((u[0], u[0] + t), (u[1] - t, u[1])):
        solid.face([(a, v[0], OFFICE_ROOF), (b, v[0], OFFICE_ROOF), (b, v[0], PARAPET), (a, v[0], PARAPET)], "white_panel", [SWATCH["white_panel"]] * 4, facing=(0, -1, 0))  # fmt: skip
    yield solid

    for core, slot in zip(CORES_U, CORE_SLOTS):
        yield build_core(core, slot)
    on_roof = OFFICE_ROOF + SEAM
    for part in PLANT_U:
        yield box("plant", part, PLANT_V, on_roof, PLANT_TOP, "grey_panel", "white_panel", shade=BOX_SHADE)
    for part in PLANT_LOW_U:
        yield box("plant front", part, (PLANT_LOW_V[0], PLANT_LOW_V[1] - SEAM), on_roof, PLANT_LOW_TOP, "grey_panel", "white_panel", shade=BOX_SHADE)  # fmt: skip
    for part in LIFT_U:
        yield box("lift head", part, LIFT_V, on_roof, LIFT_TOP, "grey_panel", shade=BOX_SHADE)
    for part in OFFICE_SOLAR_U:
        inside_part = [lift for lift in LIFT_U if part[0] < lift[0] < part[1] or part[0] < lift[1] < part[1]]
        assert not inside_part, "a solar band runs into a lift head"
        yield box("office solar", part, OFFICE_SOLAR_V, on_roof, OFFICE_ROOF + SOLAR_THICK, "solar")


def build_core(core, slot):
    solid = Solid("core")
    foot = DECK - 0.05  # sunk into the deck
    bars = [z + half for z in CORE_BARS for half in (-CORE_BAR / 2, CORE_BAR / 2)]
    levels = [foot, *bars, CORE_SLOT_TOP, CORE_TOP]
    glass = [(foot, bars[0]), *zip(bars[1::2], [*bars[2::2], CORE_SLOT_TOP])]

    def look(middle):
        x, y, z = middle
        east = y > CORE_V[1] - 1e-6
        pane = within(z, glass)
        if east and slot[0] < x < slot[1] and pane:
            uv = lambda p, side: ((p[0] - slot[0]) / SHEET_METRES, strip_t("core", (p[2] - pane[0]) / (pane[1] - pane[0])))
            return PANEL_DEPTH, "clear_glass", uv, lambda p: 1.0
        return white(middle, DECK, CORE_TOP, None, (0, 1, 0) if core[0] < x < core[1] else (1, 0, 0))

    corner = [(core[1], CORE_V[0]), (core[1], CORE_V[1]), (slot[1], CORE_V[1]), (slot[0], CORE_V[1]), (core[0], CORE_V[1]), (core[0], CORE_V[0])]  # fmt: skip
    bottom, top = relief(solid, corner, levels, look, SWATCH)
    solid.flat(bottom, lambda x, y: foot, "white_panel", up=False, uv=lambda p: SWATCH["white_panel"])
    # A parapet with the roof sunk inside it: the tower looks down on both.
    (u0, u1), (v0, v1), t = core, CORE_V, PARAPET_THICK
    inner = [(u0 + t, v0 + t), (u1 - t, v0 + t), (u1 - t, v1 - t), (u0 + t, v1 - t)]
    solid.flat(top, lambda x, y: CORE_TOP, "white_panel", holes=[inner], uv=lambda p: SWATCH["white_panel"])
    solid.flat(inner, lambda x, y: CORE_ROOF, "roof_white", uv=lambda p: SWATCH["roof_white"])
    for a, b in zip(inner, inner[1:] + inner[:1]):
        to_middle = (np.array(inner[0]) + inner[2]) / 2 - (np.array(a) + b) / 2
        solid.face([(*a, CORE_ROOF), (*b, CORE_ROOF), (*b, CORE_TOP), (*a, CORE_TOP)], "white_panel", [SWATCH["white_panel"]] * 4, facing=(*to_middle, 0))  # fmt: skip
    return solid


terrace_edge = Spline(TERRACE)


def terrace_line():
    """The curved edge from south to north, in half bays, with the number of the half bay each point starts."""
    fine = np.linspace(TERRACE_GLASS_U[1], TERRACE_GLASS_U[0], 4001)
    length = np.append(0, np.cumsum(np.hypot(np.diff(fine), np.diff([terrace_edge(u) for u in fine]))))
    halves = 2 * round(length[-1] / TERRACE_BAY)
    glass = np.interp(np.linspace(0, length[-1], halves + 1), length, fine)
    # The pieces at the corners are 3 m long: any shorter, and the set-back strip behind them would cross itself.
    south, north = [HALL_U[1]], np.array([-106.5, -109.0, HALL_U[0]])
    return [(u, terrace_edge(u)) for u in (*south, *glass, *north)], halves


def build_terrace():
    curve, halves = terrace_line()
    middles = np.array([(np.array(a) + b) / 2 for a, b in pairwise(curve)])
    lit = runs(halves // 2, TERRACE_LIT, (8, 18), (1, 3))
    levels = [SKIRT, 0.0, 0.15, YARD_FLOOR, 1.40, TERRACE_FOOT, TERRACE_GLASS, TERRACE_GLASS_TOP, TERRACE_LEDGE, DECK - DECK_EDGE]
    bands = [(SKIRT, TERRACE_FOOT, 2), (TERRACE_FOOT, TERRACE_GLASS, 1), (TERRACE_GLASS, TERRACE_GLASS_TOP, 2), (TERRACE_GLASS_TOP, TERRACE_LEDGE, 2), (TERRACE_LEDGE, DECK, 2)]  # fmt: skip

    def look(middle):
        x, y, z = middle
        low, high, panels = next(b for b in bands if b[0] < z < b[1])
        near = np.hypot(*(middles - middle[:2]).T)
        if near.min() > 1e-6:  # the ends and the back
            if z < TERRACE_FOOT:
                return 0.0, "grey_panel", lambda p, side: SWATCH["grey_panel"], lambda p: BOX_SHADE * ground_shade(p[2])
            return white(middle, low, high, panels, (1, 0, 0))
        half = int(near.argmin()) - 1  # one piece comes before the glass
        bay, glazed = half // 2, 0 <= half < halves
        if z < YARD_FLOOR and YARD_U[0] < x < YARD_U[1]:
            # The open yard's floor runs out to the curve, and its front face down as the skirt. relief() makes the
            # floor itself, as the step between this cell and the sunken one above it, and shades it by 0.95. It is
            # dark in itself because the app lets the evening sun in here, through the building.
            tint = lambda p: YARD_FLOOR_SHADE * (ground_shade(p[2]) if p[2] < YARD_FLOOR - 1e-6 else 1 / 0.95)
            return 0.0, "dark_gap", lambda p, side: SWATCH["dark_gap"], tint
        if z < TERRACE_FOOT:
            depth, material, tint = (YARD_DEPTH, "dark_gap", 1.0) if YARD_U[0] < x < YARD_U[1] else (FOOT_DEPTH, "grey_panel", BOX_SHADE)
            return depth, material, lambda p, side: SWATCH[material], lambda p: tint * ground_shade(p[2])
        if TERRACE_LEDGE < z:
            if within(x, SHADOW_GLASS):
                return SHADOW_DEPTH, "coated_glass", half_bay("terrace", 4, half % 2, low, DECK - DECK_EDGE), lambda p: 1.0
            return SHADOW_DEPTH, "dark_gap", lambda p, side: (0.5, strip_t("shadow", 0.5)), lambda p: SHADOW_SHADE
        if glazed and TERRACE_GLASS < z < TERRACE_GLASS_TOP:
            pane = bay * 3 % 4 if lit[bay] else 4
            return TERRACE_GLASS_DEPTH, "coated_glass", half_bay("terrace", pane, half % 2, low, high), lambda p: 1.0
        t = tone((x, y, z))
        return 0.0, "white_panel", lambda p, side: ((half + side) / 2 / WALL_ALONG, white_t(p[2], low, high, panels)), lambda p: t  # fmt: skip

    def half_bay(strip, pane, part, low, high):
        return lambda p, side: ((pane + (part + side) / 2) / 5, strip_t(strip, (p[2] - low) / (high - low)))

    back = HALL_V[1] + SEAM
    outline = [*curve, (HALL_U[0], back), (HALL_U[1], back)]
    solid = Solid("terrace")
    bottom, top = relief(solid, outline, levels, look, SWATCH)
    solid.flat(bottom, lambda x, y: SKIRT, "dark_gap", up=False, uv=lambda p: SWATCH["dark_gap"])
    solid.flat(top, lambda x, y: DECK - DECK_EDGE, "dark_gap", uv=lambda p: SWATCH["dark_gap"])
    yield solid
    yield build_deck(curve, back)
    for u in TERRACE_COLUMNS:
        lean = (terrace_edge(u + 0.01) - terrace_edge(u - 0.01)) / 0.02
        out = np.array([-lean, 1]) / math.hypot(lean, 1)
        x, y = np.array([u, terrace_edge(u)]) - COLUMN_BEHIND * out
        # They end inside the floor's block: the two undersides must not share a plane.
        yield pillar("terrace column", x, y, COLUMN_RADIUS, SKIRT + 0.05, TERRACE_FOOT + 0.05, "concrete")
    for part in CORE_BOX_U:
        yield box("core box", part, CORE_BOX_V, DECK + SEAM, CORE_BOX_TOP, "grey_panel", "white_panel", shade=BOX_SHADE)
    for part in LOW_BOX_U:
        yield box("low box", part, LOW_BOX_V, DECK + SEAM, LOW_BOX_TOP, "grey_panel", "white_panel", shade=BOX_SHADE)


def build_deck(curve, back):
    """The terrace's roof: a thin slab out to the curve, brown-grey with a pale strip along its edge."""
    solid = Solid("deck")
    low = DECK - DECK_EDGE + 0.02  # a wide seam: the slab's thin ends must not count as the wall below
    ends, back = (HALL_U[0] + 0.03, HALL_U[1] - 0.03), back + 0.03  # clear of the planes of the walls above and below
    curve = [(ends[1], curve[0][1]), *curve[1:-1], (ends[0], curve[-1][1])]
    line_in = []
    for (u0, v0), (u1, v1) in pairwise(curve):
        way = np.array([u1 - u0, v1 - v0]) / math.hypot(u1 - u0, v1 - v0)
        line_in.append(((u0 + u1) / 2 - CREAM * way[1], (v0 + v1) / 2 + CREAM * way[0]))
    by_u = np.array(sorted(line_in))
    kept = [p for p in line_in if ends[0] + 0.3 < p[0] < ends[1] - 0.3]
    south, north = ((u, float(np.interp(u, *by_u.T))) for u in ends[::-1])
    kept = [south, *kept, north]
    top = lambda points: [np.array([*p, DECK]) for p in points]
    white, plain_uv = "roof_white", lambda p: SWATCH["roof_white"]
    cream = to_linear(rgb(CREAM_COLOUR)) / to_linear(rgb("#E8E8E3"))  # turns the roof's white into the strip's colour
    solid.strip(top(curve), top(kept), white, (0, 0, 1), uv=plain_uv, shade=lambda p: cream)
    solid.flat([*kept, (ends[0], back), (ends[1], back)], lambda x, y: DECK, "concrete", shade=lambda p: DECK_SHADE)
    ring = [*curve, north, (ends[0], back), (ends[1], back), south]
    solid.flat(ring, lambda x, y: low, "concrete", up=False, shade=lambda p: 0.8)
    for i, (a, b) in enumerate(zip(ring, ring[1:] + ring[:1])):
        side = [(*a, low), (*b, low), (*b, DECK), (*a, DECK)]
        if i < len(curve) or i == len(ring) - 1:
            solid.face(side, white, [SWATCH[white]] * 4, None, [cream] * 4)
        else:
            solid.face(side, "concrete")
    return solid


# ================================================================ ends
def build_ends():
    yield block("north slot", NORTH_SLOT, SKIRT, SLOT_TOP, "white_panel", "concrete")
    yield block("south slot", SOUTH_SLOT, SKIRT, SLOT_TOP, "white_panel", "concrete")
    yield box("tab", (TAB_U[0], TAB_U[1] - SEAM), TAB_V, SKIRT, TAB_TOP, "white_panel", "concrete")
    for u, v in GUIDEWAYS:
        yield box("guideway", u, v, SLOT_TOP + SEAM, GUIDEWAY_TOP, "concrete")
    for u, v in STATION_ROOFS:
        yield ribbed(box("station roof", u, v, STATION_TOP - STATION_THICK, STATION_TOP, "white_panel", "white_panel", "grey_panel"), v)
    for u in SCREENS:
        yield build_screen(u, SCREEN_V, SLOT_TOP + SEAM, STATION_TOP - STATION_THICK - SEAM)
    for u, v in WHITE_BOXES:
        yield box("white box", u, v, SLOT_TOP + SEAM, WHITE_BOX_TOP, "white_panel")
    for u in EAST_ENDS:
        yield box("slot east end", u, (EAST_END_V[0] + SEAM, EAST_END_V[1]), SLOT_TOP + SEAM, EAST_END_TOP, "white_panel")
    for u, v in CONNECTORS if NORTH_CONNECTOR else CONNECTORS[1:]:
        fall = (CONNECTOR_TOP[1] - CONNECTOR_TOP[0]) / (v[1] - 75)
        yield box(
            "connector", u, (v[0] + SEAM, v[1]), CONNECTOR_FOOT, lambda x, y, f=fall: CONNECTOR_TOP[0] + f * max(y - 75, 0), "white_panel"
        )
        for face, out in zip(u, (-1, 1)):
            yield build_link_window(face, out, v)
        for along in np.arange(v[0] + 6, v[1], CONNECTOR_COLUMNS):
            for x in (u[0] + 1.5, u[1] - 1.5):
                yield pillar("connector column", x, along, 0.4, SKIRT, CONNECTOR_FOOT, "concrete", 12)


def ribbed(solid, v):
    """Turns a block's grey underside into ribbed metal."""
    for i, (ids, material, uvs, normals, shades) in enumerate(solid.triangles):
        if material == "grey_panel" and normals[0][2] < -0.5:
            points = [solid.points[k] for k in ids]
            uvs = [(p[0] / SHEET_METRES, strip_t("under", 0.05 + 0.2 * (p[1] - v[0]) / (v[1] - v[0]))) for p in points]
            solid.triangles[i] = (ids, material, uvs, normals, shades)
    return solid


def build_screen(u, v, low, high):
    """The glass box round a station's platform, in two rows of panes."""
    corner = [(u[0], v[0]), (u[1], v[0]), (u[1], v[1]), (u[0], v[1])]
    outline = []
    for a, b in zip(corner, corner[1:] + corner[:1]):
        pieces = max(round(math.dist(a, b) / 9.5), 1)
        outline += [tuple(np.array(a) + (np.array(b) - a) * i / pieces) for i in range(pieces)]
    half = (high - low) / 2

    def uv(p, middle, out):
        axis = 0 if abs(out[1]) > abs(out[0]) else 1
        (first, last) = (u, v)[axis]
        size = (last - first) / max(round((last - first) / 9.5), 1)
        piece = math.floor((middle[axis] - first) / size)
        row = low if middle[2] < low + half else low + half
        return 0.5 + 0.5 * ((p[axis] - first) / size - piece), strip_t("cool", (p[2] - row) / half)

    return extrude("station screen", outline, low, high, "coated_glass", rows=[low + half], uv=uv, swatch=SWATCH)


def build_link_window(face, out, v):
    """The window strip along one side of a connector, following its falling roof."""
    solid = Solid("connector window")
    ends = (v[0] + LINK_PANE, v[1] - LINK_PANE)
    panes = round((ends[1] - ends[0]) / LINK_PANE)
    head = lambda y: np.interp(y, v, CONNECTOR_TOP) - LINK_HEAD
    deep, proud = face - 0.05 * out, face + 0.05 * out
    cuts = [ends[0] + (ends[1] - ends[0]) * k / panes for k in (*range(0, panes, 5), panes)]
    row = lambda x, y: [np.array([x, y, head(y) - LINK_WINDOW]), np.array([x, y, head(y)])]
    dark = [SWATCH["clear_glass"]] * 4
    for i, (a, b) in enumerate(pairwise(cuts)):
        s = 0.1 * (min(5 * (i + 1), panes) - 5 * i)
        (fa, ha), (fb, hb), (ba, ta), (bb, tb) = row(proud, a), row(proud, b), row(deep, a), row(deep, b)
        front = [(0, strip_t("cool", 0)), (s, strip_t("cool", 0)), (s, strip_t("cool", 1)), (0, strip_t("cool", 1))]
        solid.face([fa, fb, hb, ha], "clear_glass", front, facing=(out, 0, 0))
        solid.face([ba, bb, tb, ta], "clear_glass", dark, facing=(-out, 0, 0))
        solid.face([fa, fb, bb, ba], "clear_glass", dark, facing=(0, 0, -1))
        solid.face([ha, hb, tb, ta], "clear_glass", dark, facing=(0, 0, 1))
    for y, way in zip(ends, (-1, 1)):
        (f, h), (b, t) = row(proud, y), row(deep, y)
        solid.face([f, h, t, b], "clear_glass", dark, facing=(0, way, 0))
    return solid


# ================================================================ trusses
LOWER_CURVES = [Spline(span) for span in LOWER_CHORD]


def lower_chord(u):
    return next(curve for curve in LOWER_CURVES if u <= curve.x[-1] or curve is LOWER_CURVES[-1])(u)


def upper_chord(u):
    return under_roof(u) - CHORD_DROP


def wing_bays(wing):
    """The points where a wing truss's web meets its chords, from the tip to the hinge, and the two columns."""
    a, b = TRUSS_COLUMNS[wing]
    hinge = HINGES[wing]
    inner = a if wing else b
    reach = [inner + (hinge - inner) * k / 5 for k in range(1, 5)]
    between = [a + (b - a) * k / 4 for k in range(5)]
    outer = [(b + 6.1 * k if wing else a - 6.1 * k) for k in range(1, 8)]
    return sorted([*reach, *between, *outer]), (a, b)


def chord(name, height, v, ends):
    """A main tube along the building. height and v are functions of u, or v is one number."""
    steps = max(round(abs(ends[1] - ends[0]) / 3.05), 1)
    at = v if callable(v) else lambda u: v
    return tube(name, [(u, at(u), height(u)) for u in np.linspace(*ends, steps + 1)], CHORD / 2, "white_steel", 8)


def web(p, q, size=WEB):
    return tube("web", [p, q], size / 2, "white_steel", 6)


def build_wing_truss(wing, v, ends):
    """The part of a wing truss that lies between two u, without its columns."""
    apart = lambda u: upper_chord(u) - lower_chord(u) - 0.25  # nearer than this, one chord lies inside the other
    yield chord("upper chord", upper_chord, v, ends)
    clear = [u for u in np.linspace(*ends, 400) if apart(u) > 0]
    yield chord("lower chord", lower_chord, v, (clear[0], clear[-1]))
    bays, (first, last) = wing_bays(wing)
    inside_part = lambda *us: all(ends[0] - 6.2 < u < ends[1] + 6.2 for u in us) and any(ends[0] < u < ends[1] for u in us)
    for u in bays:
        if u in (first, last) and v == OUTER_V:
            continue  # the column's mast stands here
        if inside_part(u) and apart(u) > 0:
            yield web((u, v, lower_chord(u)), (u, v, upper_chord(u)))
    for a, b in pairwise(bays):
        # A diagonal climbs away from the nearest column, so it turns at each column and half way between them.
        foot, head = (a, b) if (first - 1 < a < (first + last) / 2 - 1 or a > last - 1) else (b, a)
        if foot in (first, last) and v == OUTER_V:
            continue  # the strut from the column's head stands here
        if inside_part(a, b) and apart(foot) > 0:
            yield web((foot, v, lower_chord(foot)), (head, v, upper_chord(head)))


def build_outer_line():
    """The line in front of the west glass, whole: two wings on their columns and the open centre truss between them."""
    v = OUTER_V
    steel = "white_steel"
    for wing, ends in enumerate(((ROOF_SPANS[0][0][0] + 0.1, HINGES[0]), (HINGES[1], ROOF_SPANS[2][-1][0] - 0.1))):
        yield from build_wing_truss(wing, v, ends)
        bays, columns = wing_bays(wing)
        for u in bays[::2]:
            if upper_chord(u) - lower_chord(u) > CHORD:
                yield web((u, v, lower_chord(u)), (u, ROOF_STRUT_V, under_roof(u) + 0.1), STRUT)
        for u in columns:
            head = lower_chord(u)
            # A casing with a flat top, a neck that narrows to a collar under the lower chord, and a tapered mast above.
            neck_foot = NECK[0] + (NECK[0] - NECK[1]) * 0.1 / (NECK_TOP - CASING_TOP)
            for name, path, radii in (
                ("column", (DEPARTURES_TOP - 0.05, CASING_TOP), (CASING, CASING)),
                ("neck", (CASING_TOP - 0.1, NECK_TOP, head), (neck_foot, NECK[1], NECK[1])),
                ("collar", (NECK_TOP, NECK_TOP + COLLAR_HIGH), (COLLAR, COLLAR)),
                ("mast", (head - 0.1, upper_chord(u)), MAST),
            ):
                yield tube(name, [(u, v, z) for z in path], radii, steel, 20)
            i = bays.index(u)
            for x in (bays[i - 1], u - HEAD_STRUTS, u + HEAD_STRUTS, bays[i + 1]):
                yield web((u, v, head), (x, v, upper_chord(x)))
    for u in HINGES:
        yield ball("hinge", (u, v, (upper_chord(u) + lower_chord(u)) / 2), HINGE_BALL, steel)

    # The centre truss: one lower chord, and an upper chord along each edge of the oval above it.
    def edge(side):
        return lambda u: v + side * max(OVAL_HALF_WIDTH * (1 - ((u - OVAL_MIDDLE) / OVAL_HALF_LENGTH) ** 2), 0.12)

    clear = [u for u in np.linspace(*HINGES, 400) if upper_chord(u) - lower_chord(u) > 0.25]
    yield chord("lower chord", lower_chord, v, (clear[0], clear[-1]))
    for side in (-1, 1):
        yield chord("oval chord", upper_chord, edge(side), HINGES)
    bay = (HINGES[1] - HINGES[0]) / 9
    for k in range(1, 9):
        u = HINGES[0] + bay * k
        for x in (u - bay / 2, u, u + bay / 2):
            for side in (-1, 1):
                # The feet stand a little apart, or the faces of a narrow pair would lie in one plane.
                yield web((u, v + 0.1 * side, lower_chord(u)), (x, edge(side)(x), upper_chord(x)))


def build_trellis_trusses():
    """The four inner lines, built only where the open ends show them. Their inner ends lie in the hall's end walls."""
    for v in TRUSS_LINES[1:]:
        yield from build_wing_truss(0, v, (ROOF_SPANS[0][0][0] + 0.1, HALL_U[0] + 0.1))
        yield from build_wing_truss(1, v, (HALL_U[1] - 0.1, ROOF_SPANS[2][-1][0] - 0.1))


# ================================================================ west side
def build_west():
    face = HALL_V[0] - SEAM
    outline = [*DEPARTURES, (HALL_U[1], face), (HALL_U[0], face)]
    yield block("departures level", outline, SKIRT, DEPARTURES_TOP, "concrete")
    yield box("canopy", HALL_U, (CANOPY_V[0], face), CANOPY_TOP - CANOPY_THICK, CANOPY_TOP, "white_panel")
    for u in SHIELD_U:
        yield build_shield(u)
    yield build_letters()


def build_shield(u):
    """Pale aluminium in ten rows, each with a thin band of glass, standing off the hall's wall."""
    v = (HALL_V[0] - SHIELD_PROUD, HALL_V[0] + 0.05)
    low = CANOPY_TOP + 0.02
    rows = [CANOPY_TOP + GRID[1] * k for k in range(1, 10)]

    def uv(p, middle, out):
        if abs(out[0]) > 0.5 or out[1] > 0:
            return SWATCH["shield"]
        row = math.floor((middle[2] - CANOPY_TOP) / GRID[1])
        return (p[0] + 3.5) / (5 * GRID[0]), strip_t("shield", (p[2] - CANOPY_TOP) / GRID[1] - row)

    outline = [(u[0], v[0]), (u[1], v[0]), (u[1], v[1]), (u[0], v[1])]
    return extrude("light shield", outline, low, SHIELD_TOP, "grey_panel", rows=rows, uv=uv, swatch={"grey_panel": SWATCH["shield"]})


def build_letters():
    """The terminal's name, from the outlines of Blender's own font."""
    curve = bpy.data.curves.new("letters", "FONT")
    curve.body, curve.resolution_u = LETTERS, 5
    curve.space_word, curve.offset = 0.7, 0.012  # the photo's words stand close and its strokes are heavy (w2c.jpg)
    item = bpy.data.objects.new("letters", curve)
    bpy.context.scene.collection.objects.link(item)

    def outline(space):
        curve.space_character = space
        bpy.context.view_layer.update()
        mesh = item.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        points = np.array([p.co[:2] for p in mesh.vertices])
        return points, [tuple(f.vertices) for f in mesh.polygons], np.ptp(points[:, 0]) / np.ptp(points[:, 1])

    # The photo's letters are a tenth narrower than the font's and stand further apart.
    points, faces, natural = outline(LETTERS_SPACING)
    print(f"LETTERS drawn at {(LETTERS_U[1] - LETTERS_U[0]) / LETTERS_HIGH / natural:.3f} of the font's own width")
    points = (points - points.min(0)) / np.ptp(points, axis=0) * (LETTERS_U[1] - LETTERS_U[0], LETTERS_HIGH) + (LETTERS_U[0], LETTERS_FOOT)
    bpy.data.objects.remove(item)

    solid, dark = Solid("letters"), "dark_gap"
    front, back = HALL_V[0] - LETTERS_PROUD, HALL_V[0] + 0.05
    at = lambda i, v: np.array([points[i][0], v, points[i][1]])
    edges = {}
    for face in faces:
        for i in range(1, len(face) - 1):
            corner = (face[0], face[i], face[i + 1])
            (x0, z0), (x1, z1), (x2, z2) = points[list(corner)]
            if (x1 - x0) * (z2 - z0) - (x2 - x0) * (z1 - z0) < 0:
                corner = corner[::-1]
            for v, out in ((front, -1), (back, 1)):
                solid.face([at(c, v) for c in corner], dark, [SWATCH[dark]] * 3, facing=(0, out, 0))
            for a, b in zip(corner, corner[1:] + corner[:1]):
                if (b, a) in edges:
                    del edges[b, a]
                else:
                    edges[a, b] = True
    for a, b in edges:  # the outline, with the letter on its left
        way = points[b] - points[a]
        solid.face([at(a, front), at(b, front), at(b, back), at(a, back)], dark, [SWATCH[dark]] * 4, facing=(way[1], 0, -way[0]))
    return solid


# ================================================================ textures and materials
def draw_sheet():
    """The shared sheet: colour, normals, and light at night at half the size."""
    colour, bump = blank(SHEET, SHEET, rgb("#3A3C3E")), blank(SHEET, SHEET, (0.5, 0.5, 1.0))
    glow = np.zeros((SHEET, SHEET, 3))
    low = 0
    assert sum(pixels + GUTTER for pixels, _ in STRIPS.values()) <= SHEET, "the sheet is full"
    for name, (pixels, metres) in STRIPS.items():
        face, depth, light = DRAW[name](pixels, metres)
        rows = slice(max(low - GUTTER // 2, 0), low + pixels + GUTTER // 2)
        pad = ((low - rows.start, GUTTER // 2), (0, 0))
        normal = textures.normal_map(
            np.pad(depth, 2, mode="edge"), ALONG.get(name, SHEET_METRES) * (SHEET + 4) / SHEET, metres * (pixels + 4) / pixels, wrap=False
        )
        colour[rows] = np.pad(face, (*pad, (0, 0)), mode="edge")
        bump[rows] = np.pad(normal[2:-2, 2:-2], (*pad, (0, 0)), mode="edge")
        glow[rows] = np.pad(light, (*pad, (0, 0)), mode="edge")
        low += pixels + GUTTER
    colour[rows.stop :], bump[rows.stop :] = colour[rows.stop - 1], bump[rows.stop - 1]  # no dark row at the top either
    glow = (glow[0::2, 0::2] + glow[1::2, 0::2] + glow[0::2, 1::2] + glow[1::2, 1::2]) / 4
    return colour, bump, to_srgb(glow)


def bars(size, places, half, soft=1.2):
    """Straight lines across one side of a strip, that do not wrap."""
    where = np.arange(size) + 0.5
    return np.max([np.clip((half + soft - np.abs(where - p)) / soft, 0, 1) for p in places], axis=0)


def draw_wall():
    """The tile of white panels: 12.0 by 10.8 m, colour only. It wraps both ways."""
    face, across, up = blank(WALL_TILE, WALL_TILE, rgb(WALL_COLOUR)), WALL_TILE // WALL_ALONG, WALL_TILE // WALL_UP
    for i in range(WALL_ALONG):
        for j in range(WALL_UP):  # panels differ by less than 1 L*
            face[up * j : up * (j + 1), across * i : across * (i + 1)] *= 1 - 0.008 * tone_rng.random()

    def joints(size, metres):
        """Soft lines whose middle strength is as wide as the joint."""
        soft = 1.2
        half = max(JOINT_WIDE / 2 * size / metres - soft / 2, 0)
        return np.max([line(WALL_TILE, i, half, soft) for i in range(0, WALL_TILE, size)], axis=0)

    joint = np.maximum(joints(across, JOINT[0])[None, :], joints(up, JOINT[1])[:, None])
    return blend(face, rgb(WALL_COLOUR) * WALL_JOINT, joint)


def draw_glass(pixels, sill, head, panes, frame, across, rails, lit, colour):
    """A row of panes, darker at the sill, with bars between them. lit is each pane's level at night."""
    up = (np.arange(pixels) + 0.5) / pixels
    face = (rgb(sill) + (rgb(head) - rgb(sill)) * up[:, None])[:, None, :] * np.ones((1, SHEET, 1))
    light = np.zeros_like(face)
    for i, level in enumerate(lit):
        part = slice(SHEET * i // panes, SHEET * (i + 1) // panes)
        face[:, part] *= 1 + 0.10 * (rng.random() - 0.5)
        light[:, part] = level * ((0.65 + 0.35 * up) / 0.825)[:, None, None] * colour
    solid = np.max([line(SHEET, SHEET * i / panes, across, 1.2) for i in range(panes)], axis=0)[None, :] if across else np.zeros((1, SHEET))
    solid = np.maximum(solid, bars(pixels, *rails)[:, None] if rails else 0) * np.ones((pixels, 1))
    return blend(face, rgb(frame), solid), 0.02 * solid, light * (1 - solid[..., None])


def draw_terrace(pixels, metres):
    rails = [(z - TERRACE_GLASS) / metres * pixels for z in (9.2, 10.7, 12.2)]
    levels = [0.45 * k for k in (1.08, 0.94, 1.02, 0.96)] + [0]
    face, depth, light = draw_glass(pixels, "#1E3034", "#2F4448", 5, "#5E6C6E", 5, (rails, 2.5), levels, COOL)
    light[:10] = 0  # a dark sill, so that far away no light spills into the white wall next to it on the sheet
    return face, depth, light


def draw_office(pixels, metres):
    levels = [0.50 * k for k in (1.1, 0.9, 1.0, 0.95, 1.05)] + [0] * 5
    face, depth, light = draw_glass(pixels, "#14191C", "#2A3338", 10, "#6E7577", 4, None, levels, COOL)
    blind = np.s_[int(pixels * 0.6) :, SHEET * 7 // 10 + 6 : SHEET * 8 // 10 - 6]  # a pale one in one pane of ten
    face[blind] = rgb("#6B6862")
    rail = bars(pixels, [(28.6 - WINDOW) / metres * pixels], 4.5)[:, None] * np.ones((1, SHEET))
    return blend(face, rgb("#C9C9C4"), rail), np.maximum(depth, 0.03 * rail), light * (1 - rail[..., None])


def draw_hall(pixels, metres):
    return draw_glass(pixels, "#1E3034", "#2F4448", 8, "#1E3034", 0, None, [0.60] * 7 + [0], NEUTRAL)


def draw_core(pixels, metres):
    return draw_glass(pixels, "#14191C", "#2A3338", 1, "#14191C", 0, None, [0.40], COOL)


def draw_flat(shade):
    return lambda pixels, metres: (blank(SHEET, pixels, rgb(shade)), np.zeros((pixels, SHEET)), np.zeros((pixels, SHEET, 3)))


def ribs(count, half, soft):
    return np.max([line(SHEET, SHEET * i / count, half, soft) for i in range(count)], axis=0)[None, :]


def draw_under(pixels, metres, end=False):
    """Ribbed grey metal. Near the glass it takes a little of the hall's light."""
    groove = ribs(round(SHEET_METRES / RIB), 6, 5) * np.ones((pixels, 1))
    face = blend(blank(SHEET, pixels, rgb("#8C8A87")), rgb("#8C8A87") * 0.82, groove)
    if end:
        away = (np.arange(SHEET) + 0.5)[None, :] / SHEET * SHEET_METRES * np.ones((pixels, 1))
    else:
        away = (1 - (np.arange(pixels) + 0.5)[:, None] / pixels) * metres * np.ones((1, SHEET))
    near = np.clip(1 - away / UNDER_FADE, 0, 1)
    return face, -0.03 * groove, UNDER_GLOW * near[..., None] * NEUTRAL * to_linear(face)


def draw_louvre(pixels, metres):
    """Pale blades across the trellis with a shadowed gap after each."""
    gap = ribs(round(ROOF_METRES / RIB), 2.5, 4) * np.ones((pixels, 1))
    return blend(blank(SHEET, pixels, rgb("#BEC2C2")), rgb("#8F9596"), gap), -0.05 * gap, np.zeros((pixels, SHEET, 3))


def draw_shield(pixels, metres):
    """One row of the light shield: a pale aluminium panel under a thin band of glass."""
    up = (np.arange(pixels) + 0.5) / pixels
    band = np.clip((np.minimum(up - 0.78, 0.98 - up) * pixels + 1) / 2, 0, 1)[:, None] * np.ones((1, SHEET))
    joint = ribs(5, 2.0, 2.0) * np.ones((pixels, 1))
    face = blend(blend(blank(SHEET, pixels, rgb("#C3C9C9")), rgb("#C3C9C9") * 0.85, joint), rgb("#3C4C4F"), band * (1 - joint))
    return face, -0.02 * np.maximum(band, joint * 0.3), ((0.20 + 0.15 * band) * (1 - joint))[..., None] * NEUTRAL


def draw_panes(sill, head):
    def draw(pixels, metres):
        levels = [0.60 * k for k in (1.04, 0.97, 1.0, 1.03, 0.96)]
        face, depth, light = draw_glass(pixels, sill, head, 5, "#BFC4C1", 4, ((0, pixels), 1.3), levels, NEUTRAL)
        return face, 0.3 * depth, light  # flatter bars: at full depth they flash white in a low sun

    return draw


def draw_shop(pixels, metres):
    return draw_glass(pixels, "#14191C", "#2A3338", 10, "#6E7577", 5, ((0, pixels), 1.3), [0.75 * k for k in (1, 0.95, 1.04, 1, 0.97, 1.03, 1, 0.98, 1.02, 1.01)], WARM)  # fmt: skip


def draw_cool(pixels, metres):
    left = draw_glass(pixels, "#14191C", "#2A3338", 10, "#6E7577", 5, ((0, pixels), 1.2), [0.40] * 10, COOL)
    right = draw_glass(pixels, "#1E3034", "#2F4448", 10, "#BFC4C1", 5, ((0, pixels), 1.0), [0.60] * 10, COOL)
    for one, two in zip(left, right):
        one[:, SHEET // 2 :] = two[:, SHEET // 2 :]
    return left


def draw_solar(pixels, metres):
    """Black modules 1.07 m long, a pale frame at every second joint."""
    frame, joint = ribs(14, 1.0, 1.4) * np.ones((pixels, 1)), ribs(28, 0.6, 1.4) * np.ones((pixels, 1))
    face = blend(blend(blank(SHEET, pixels, rgb("#23262B")), rgb("#454A50"), joint), rgb("#8E9396"), frame)
    return face, 0.005 * frame, np.zeros((pixels, SHEET, 3))


def draw_skylight(across, along, level):
    """Blue-green glass with pale grey bars: so many across the 30 m, and lines along at these parts of the height."""

    def draw(pixels, metres):
        length = bars(pixels, [pixels * a for a in along], 1.0)[:, None] if along else 0
        bar = np.maximum(ribs(across, 1.6, 1.6), length) * np.ones((pixels, 1))
        face = blend(blank(SHEET, pixels, rgb("#7FB0B0")), rgb("#B4BDBB"), bar)
        return face, 0.03 * bar, (level * (1 - bar))[..., None] * NEUTRAL

    return draw


# Strips that lie on the roof run 30 m along instead of 15.
ALONG = {name: ROOF_METRES for name in ("louvre", "solar", "lane", "oval")}
DRAW = {
    "white": draw_flat(WALL_COLOUR),
    "terrace": draw_terrace,
    "office": draw_office,
    "hall": draw_hall,
    "core": draw_core,
    "shadow": draw_flat("#7E7B78"),
    "dark": draw_flat("#3A3C3E"),
    "grey": draw_flat("#8C8A87"),
    "under": draw_under,
    "under_end": lambda pixels, metres: draw_under(pixels, metres, end=True),
    "louvre": draw_louvre,
    "shield": draw_shield,
    "printed": draw_panes("#778D8F", "#859B9D"),
    "panes": draw_panes("#1E3034", "#2F4448"),
    "shop": draw_shop,
    "cool": draw_cool,
    "solar": draw_solar,
    "lane": draw_skylight(12, (), 0.20),
    "oval": draw_skylight(20, (0.02, 0.265, 0.51, 0.755, 1.0), 0.30),
    "roof": draw_flat("#E8E8E3"),
}


def make_materials():
    colour, bump, glow = draw_sheet()
    colour, glow = textures.image("sheet_colour", colour), textures.image("sheet_glow", glow)
    sheet = {"base": colour, "normal": textures.image("sheet_normal", bump, data=True)}
    make = textures.material
    return {
        "white_panel": make("white_panel", roughness=0.45, base=textures.image("wall_colour", draw_wall())),
        "roof_white": make("roof_white", roughness=0.90, **sheet),  # matt: in a low sun 0.65 still goes white
        "solar": make("solar", roughness=0.20, reflection=2.0, **sheet),
        "skylight": make("skylight", roughness=0.20, glow_image=glow, reflection=5.5, **sheet),
        "white_steel": make("white_steel", "#D9DAD5", 0.50),
        "coated_glass": make("coated_glass", roughness=0.15, glow_image=glow, reflection=5.5, **sheet),
        "clear_glass": make("clear_glass", roughness=0.12, glow_image=glow, reflection=2.0, **sheet),
        "grey_panel": make("grey_panel", roughness=0.55, glow_image=glow, **sheet),
        "concrete": make("concrete", "#BDB8AE", 0.85),
        "dark_gap": make("dark_gap", roughness=0.90, **sheet),
        "printed_glass": make("printed_glass", roughness=0.25, glow_image=glow, reflection=5.5, **sheet),
        "obstruction_light": make("obstruction_light", "#5A1512", 0.50, glow=(1.0, 0.05, 0.02)),
    }


def matt_top(solid):
    """Gives every level white face of a shape the roof's matt white: the walls' satin paint goes white in a low sun."""
    for i, (ids, material, _, normals, shades) in enumerate(solid.triangles):
        if material == "white_panel" and normals[0][2] > 0.9:
            solid.triangles[i] = (ids, "roof_white", [SWATCH["roof_white"]] * 3, normals, shades)


def build():
    solids = [
        build_roof(),
        *map(build_oval, OVAL_LINES),
        build_hall(),
        *build_glass_frame(),
        *build_offices(),
        *build_terrace(),
        *build_ends(),
        *build_west(),
        *build_on_roof(),
        *build_trellis_trusses(),
        *build_outer_line(),
    ]
    totals = {}
    for solid in solids:
        matt_top(solid)
        totals[solid.name] = totals.get(solid.name, 0) + len(solid.triangles)
    for name, count in totals.items():
        print("PART", name, count, "triangles")
    return to_object("ksfo_international_terminal", solids, make_materials())


# ================================================================ measuring
def measure_terminal(path, out):
    model, report = glb.Glb(path), measure.Report()
    measure.standard(report, model, triangles=44716, megabytes=3.1, images=4)
    probe = measure.Probe(model)
    corners, names = model.corners.reshape(-1, 3), np.array([model.materials[m]["name"] for m in np.repeat(model.material, 3)])
    for axis, name, low, high in ((0, "u", -143.8, 125.0), (1, "v", -70.8, 135.0 if NORTH_CONNECTOR else 115.8), (2, "height", -5.0, 40.9)):
        report.size(f"bounding box, least {name}, m", corners[:, axis].min(), low)
        report.size(f"bounding box, most {name}, m", corners[:, axis].max(), high)

    def top(u, v):
        return probe.hit((u, v, 80), (0, 0, -1))[0][2]

    for u, height in ((-131.5, 33.8), (-68, 40.1), (-31, 35.8), (24, 35.8), (61, 40.1), (123.6, 33.8)):
        report.size(f"roof top at v -30, u {u}, m", top(u + (0.02 if u < -131 else -0.02 if u > 123 else 0), -30), height)
    edge = corners[(names == "roof_white") & (corners[:, 2] > 33) & (corners[:, 1] < 11)]  # what stands on the offices has white tops too
    report.size("roof's west edge, v", edge[:, 1].min(), -57.0)
    report.size("roof's east edge, v", edge[:, 1].max(), 8.7)
    for v in OVAL_LINES:
        report.size(f"oval ridge at u -4, v {v}, m", top(-4, v), 40.9)
    for name, u, v, height in (
        ("office roof", 0, 34, 30.9),
        ("solar band on the office roof", 0, 28, 31.05),
        ("office parapet", 0, 38.25, 31.4),
        ("plant box north", -96, 15, 34.0),
        ("plant box middle north", -37, 15, 34.0),
        ("plant box middle south", 30, 15, 34.0),
        ("plant box south", 87, 15, 34.0),
        ("plant box, lower part", 30, 11, 32.5),
        ("north core, parapet", -74, 45.25, 36.9),
        ("south core, parapet", 66, 45.25, 36.9),
        ("north core, roof inside the parapet", -74, 38, 35.7),
        ("south core, roof inside the parapet", 66, 38, 35.7),
        ("lift head", 66, 26, 35.6),
        ("box by the core", 57, 47, 21.8),
        ("low terrace box", -4, 42, 20.2),
        ("terrace deck", -30, 48, 18.1),
        ("north station roof", -122, 30, 25.7),
        ("south station roof", 115, 30, 25.7),
        ("north slot floor", -132.75 + 3.2, 53, 19.0),
        ("guideway deck", 105, 20, 19.7),
        ("slot's east end", 115, 65, 21.0),
        ("white box", 115, 52, 27.8),
        ("canopy", 0, -57.2 + 2.5, 19.0),
        ("departures level", 0, -60, 13.3),
        ("south connector, near end", 114, 75, 11.5),
        ("south connector, far end", 114, 115.7, 10.5),
    ):
        if name == "canopy":  # it lies under the roof
            report.size("canopy, m", probe.hit((u, -50, 25), (0, 0, -1))[0][2], height)
        else:
            report.size(f"{name}, m", top(u, v), height)
    for u, v in ((-80, 63.3), (-4, 50.8), (80, 65.9)):
        report.size(f"terrace edge at u {u}, v", probe.hit((u, 100, 18.0), (0, -1, 0))[0][1], v)
    measure_east(report, probe)
    measure_roof(report, model, probe, top)
    measure_west(report, model, probe)
    measure_colours(report, model, probe)
    measure_tops(report, model, probe)
    for name, factor in (("clear_glass", 2), ("coated_glass", 5.5)):
        shine = model.materials[model.material_named(name)].get("extensions", {}).get("KHR_materials_specular", {})
        report.near(
            f"{name} reflection strength", shine.get("specularFactor", 1) * min(shine.get("specularColorFactor", [1, 1, 1])), factor, 0.01
        )
    report.write(out)
    return report


def lightness(linear):
    """CIE L* of a linear colour."""
    y = float(np.dot(linear, (0.2126, 0.7152, 0.0722)))
    return 116 * np.cbrt(y) - 16 if y > 0.008856 else 903.3 * y


def measure_colours(report, model, probe):
    """The wall tile, and the colours of the terrace, read back from the file."""

    def picture(material):
        paint = model.materials[material]["pbrMetallicRoughness"]
        if "baseColorTexture" not in paint:
            return None, np.array(paint["baseColorFactor"][:3])
        texture = model.json["textures"][paint["baseColorTexture"]["index"]]
        return texture, to_linear(model.picture(texture["source"]))

    pictures = {name: picture(model.material_named(name)) for name in ("white_panel", "roof_white", "concrete", "dark_gap", "grey_panel")}

    def seen(hit):
        """The colour of the face a ray met, at its middle: the texture times the vertex colour."""
        _, name, t = hit
        shown = pictures[name][1]
        if shown.ndim == 3:
            s, v = model.uvs[t].mean(0) % 1
            shown = shown[int((1 - v) * shown.shape[0]) % len(shown), int(s * shown.shape[1])]  # glTF counts v from the top
        return shown * model.colours[t].mean(0)

    def compare(name, found, wanted):
        shown = "#" + "".join(f"{round(float(c) * 255):02X}" for c in to_srgb(found))
        report.near(f"{name}: {shown}, wanted {wanted}, largest step off", float(np.abs(to_srgb(found) - rgb(wanted)).max() * 255), 0, 1.5)

    wall = model.material_named("white_panel")
    report.near("white_panel: normal map or glow", sum(k in model.materials[wall] for k in ("normalTexture", "emissiveTexture")), 0, 0)
    texture, tile = pictures["white_panel"]
    sampler = model.json.get("samplers", [{}])[texture["sampler"]] if "sampler" in texture else {}
    report.near("wall tile wraps both ways", int(sampler.get("wrapS", 10497) == sampler.get("wrapT", 10497) == 10497), 1, 0)
    report.near("wall tile, px", max(tile.shape[:2]), WALL_TILE, 0)
    uvs = model.uvs[model.material == wall]
    report.at_least("white_panel: most tiles along one face", np.ptp(uvs[:, :, 0], axis=1).max(), 0.7)
    report.at_least("white_panel: texture coordinates run from, to", np.ptp(uvs.reshape(-1, 2), axis=0).min(), 1.0)
    # From 250 m a pixel covers 0.15 m of wall. The darkest such row over a joint, against the panel beside it.
    for name, line_of, metres in (("level", tile.mean(1), JOINT[1] * WALL_UP), ("upright", tile.mean(0), JOINT[0] * WALL_ALONG)):
        wide = round(0.15 * WALL_TILE / metres)
        rows = np.array([lightness(np.take(line_of, range(i, i + wide), axis=0, mode="wrap").mean(0)) for i in range(-wide, WALL_TILE)])
        report.at_most(f"{name} joint at 250 m, L* under the panel beside it", float(np.median(rows) - rows.min()), 3)
    up, along = WALL_TILE // WALL_UP, WALL_TILE // WALL_ALONG
    joint = to_srgb(tile[up, along // 2]) / to_srgb(tile[up // 2, along // 2])
    report.near("joint against its panel", float(joint.mean()), WALL_JOINT, 0.01)

    down = lambda u, v: probe.hit((u, v, 25), (0, 0, -1))
    west = lambda u, z: probe.hit((u, 100, z), (0, -1, 0))
    strip, deck = seen(down(-30, terrace_edge(-30) - 2)), seen(down(-30, 47))
    compare("terrace's cream strip", strip, CREAM_COLOUR)
    compare("terrace's roof edge", seen(west(-30, 18.0)), CREAM_COLOUR)
    report.at_least("cream strip lighter than the deck by, L*", lightness(strip) - lightness(deck), 18)
    compare("shadow strip, before its shade", seen(west(30, 16.5)) / SHADOW_SHADE, "#7E7B78")


def measure_tops(report, model, probe):
    """Every white surface that faces the sky is the matt one, and the walls keep their satin."""
    for name, wanted in (("roof_white", 0.90), ("white_panel", 0.45)):
        found = model.materials[model.material_named(name)]["pbrMetallicRoughness"].get("roughnessFactor", 1)
        report.near(f"{name}: roughness", found, wanted, 0.001)
    for name, u, v, start in (
        ("north station roof", -122, 30, 80), ("south station roof", 115, 30, 80), ("north white box", -122.5, -60, 80), ("south white box", 115, 52, 80),
        ("north slot's east end", -122, 65, 80), ("south slot's east end", 115, 65, 80), ("north connector", -124, 100, 80), ("south connector", 114, 100, 80),
        ("plant box", 30, 15, 80), ("plant box, lower part", 30, 11, 80), ("core box", 57, 47, 80), ("low box", -4, 42, 80),
        ("office parapet", 0, 38.25, 80), ("core parapet", 66, 45.25, 80), ("core roof", 66, 38, 80), ("kerb canopy", 0, -50, 25),
        ("ledge under the deck's edge", -4, terrace_edge(-4) - 1, 16.5),
    ):  # fmt: skip
        found = probe.hit((u, v, start), (0, 0, -1))[1]
        report.near(f"{name}, from above: {found}, wanted roof_white", int(found == "roof_white"), 1, 0)
    p = model.corners
    face = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    level = face[:, 2] > 0.9 * np.linalg.norm(face, axis=1)
    report.near("level faces of white_panel", int((level & (model.material == model.material_named("white_panel"))).sum()), 0, 0)


def measure_roof(report, model, probe, top):
    """The trellis slots, what the roof carries, and the lamps."""
    up = lambda u, v: probe.hit((u, v, 28.5), (0, 0, 1))
    for name, places in (("north", (-130.0, -125.5, -119.5, -113.5)), ("south", (104.5, 106.0, 111.5, 117.5, 122.0))):
        blocked = sum(up(u, v) is not None for u in places for v in SLOTS_V)
        report.near(f"{name} trellis: rays up through its slots that hit something", blocked, 0, 0)
        between = [v + SLOT_PITCH / 2 for v in SLOTS_V[:-1]]
        blocked = sum(up(u, v) is not None for u in places for v in between)
        report.near(f"{name} trellis: rays up between its slots that hit", blocked, len(places) * len(between), 0)
        u = places[1]
        opened = [up(u, v) is None for v in np.arange(ROOF_V[0] + 0.01, ROOF_V[1], 0.01)]
        report.near(f"{name} trellis: open share of its width", np.mean(opened), len(SLOTS_V) * SLOT / (ROOF_V[1] - ROOF_V[0]), 0.005)
    for u in (-98, -73, -46, 38, 64, 90):
        for band in SOLAR_V:
            seen = [probe.hit((u, v, 80), (0, 0, -1))[1] == "solar" for v in np.arange(band - 5, band + 5, 0.02)]
            report.near(f"solar strips in the band at u {u}, v {band}", sum(b and not a for a, b in pairwise(seen)), 5, 0)
    report.near("solar strip above the roof, m", top(-98.6, -42.4) - roof(-98.6), 0.15, 0.03)
    report.near("strip skylight above the roof, m", top(-73.3, -24.1) - roof(-73.3), 0.5, 0.03)
    for u, name in ((-85.5, "roof_white"), (-59.5, "roof_white"), (51, "roof_white"), (77, "roof_white")):
        found = probe.hit((u, -42.4, 80), (0, 0, -1))[1]
        report.at_least(f"white cross-walk at u {u}: {found}", int(found == name), 1)
    lit = model.corners[model.material == model.material_named("obstruction_light")].reshape(-1, 3)
    for u, v in LAMPS:
        near = lit[np.hypot(lit[:, 0] - u, lit[:, 1] - v) < 1]
        middle = (near.min(0) + near.max(0)) / 2
        report.near(f"lamp at v {v}: height of its centre above the roof, m", middle[2] - roof(u), 1.2, 0.03)
        report.near(f"lamp at v {v}: across, m", np.ptp(near[:, 2]), 0.5, 0.02)
        report.near(f"lamp at v {v}: distance from its place, m", math.hypot(middle[0] - u, middle[1] - v), 0, 0.05)
    away = np.min([np.hypot(lit[:, 0] - u, lit[:, 1] - v) for u, v in LAMPS], axis=0)
    report.near("faces of obstruction_light away from the two lamps", int((away > 1).sum()), 0, 0)


def measure_west(report, model, probe):
    """The glass, the shield, the lettering, the columns and the outer truss, from rays going east."""
    east = lambda u, z, v=-90: probe.hit((u, v, z), (0, 1, 0))
    for u, z, wanted in (
        (-76.4, 25.5, "grey_panel"), (60.4, 25.5, "grey_panel"), (0.7, 22.6, "printed_glass"), (-109.7, 25.5, "coated_glass"),
        (99.5, 25.5, "coated_glass"), (-55, 32.0, "coated_glass"), (0.7, 15.0, "clear_glass"),
        (0, 18.85, "white_panel"), (0, 10, "concrete"),
    ):  # fmt: skip
        found = probe.hit((u, OUTER_V + 0.4, z), (0, 1, 0))[1] if 19 < z else east(u, z)[1]
        report.at_least(f"ray east at u {u}, height {z}: {found}, wanted {wanted}", int(found == wanted), 1)
    behind = lambda u, z: probe.hit((u, OUTER_V + 0.4, z), (0, 1, 0))
    for u in SHIELD_U:
        middle = sum(u) / 2 + 0.7
        report.near("light shield, stands off the glass, m", behind(middle, 32.6)[0][1] - behind(middle, 25.5)[0][1], 0.15, 0.02)
        for end in u:
            seen = [x for x in np.arange(end - 1, end + 1, 0.02) if behind(x, 25.5)[1] == "grey_panel"]
            report.near(f"light shield ends at u {end}", max(seen) if end == u[1] else min(seen), end, 0.10)
        on = [z for z in np.arange(30.5, 32, 0.01) if behind(middle, z)[1] == "grey_panel"]
        report.size("top of the light shield, m", max(on), SHIELD_TOP)
    p = model.corners[model.material == model.material_named("dark_gap")].reshape(-1, 3)
    p = p[(p[:, 1] < HALL_V[0] - 0.1) & (p[:, 2] > 25) & (p[:, 2] < 31)]
    for name, found, target in (
        ("height, m", np.ptp(p[:, 2]), 2.9), ("foot, m", p[:, 2].min(), 26.4), ("least u", p[:, 0].min(), -42),
        ("most u", p[:, 0].max(), 21), ("stands off the glass, m", HALL_V[0] - p[:, 1].min(), 0.15),
    ):  # fmt: skip
        report.near(f"lettering, {name}", found, target, 0.02 if "off" in name else 0.10)
    for u in (*TRUSS_COLUMNS[0], *TRUSS_COLUMNS[1]):
        seen = [x for x in np.arange(u - 1.5, u + 1.5, 0.005) if probe.hit((x, OUTER_V - 5, 20), (0, 1, 0), 5.9)]
        report.near(f"column casing at u {u}, across at 20 m", max(seen) - min(seen), 2.0, 0.10)
        report.near(f"column casing at u {u}, middle", (max(seen) + min(seen)) / 2, u, 0.05)
        # Its head, looking along the building: how far it reaches from its middle towards the glass.
        def wide(z, u=u):
            return 2 * max(d for d in np.arange(0, 1.2, 0.005) if probe.hit((u - 1.5, OUTER_V + d, z), (1, 0, 0), 1.6))

        report.near(f"column at u {u}: flat top of the casing, m", probe.hit((u, OUTER_V + 0.85, 30.4), (0, 0, -1))[0][2], CASING_TOP, 0.01)
        for name, z, target in (("foot of the neck", 29.02, 1.3), ("top of the neck", 30.55, 1.0), ("collar", 30.72, 1.2)):
            report.near(f"column at u {u}: {name}, across, m", wide(z), target, 0.05)
        low, high = lower_chord(u), upper_chord(u)
        for z in (low + 1.5, high - 1.0):
            target = 2 * (MAST[0] + (MAST[1] - MAST[0]) * (z - low) / (high - low))
            report.near(f"column at u {u}: mast at {z:.1f} m, across, m", wide(z), target, 0.05)
    seen = [probe.hit((x, OUTER_V - 5, 20), (0, 1, 0), 5.9) is not None for x in np.arange(*HALL_U, 0.2)]
    report.near("columns in front of the glass", sum(b and not a for a, b in pairwise(seen)), 4, 0)
    for u, z in (point for span in LOWER_CHORD for point in span):
        if abs(u) > 130 or u > 123 or u in HINGES or u in (-86, -62, 54, 78):  # tips, hinges and column heads hide it
            continue
        under = probe.hit((u + 0.03, OUTER_V, 27.9), (0, 0, 1))[0][2]
        report.near(f"lower chord at u {u}, m", under + CHORD / 2, z, 0.10)
    for u in (-100, -40, 40, 95):
        below = min(probe.hit((u, OUTER_V + d, upper_chord(u) - 0.24), (0, 0, 1))[0][2] for d in (0, 0.02))
        report.near(f"upper chord at u {u}, below the underside, m", under_roof(u) - below - CHORD / 2, 0.5, 0.10)


def measure_east(report, probe):
    """The bands of the offices, the cores and the terrace, from rays going west."""

    def west(u, z, v=130):
        point, name, _ = probe.hit((u, v, z), (0, -1, 0))
        return point[1], name

    def edge(test, low, high):
        """Where a test that holds at low stops holding, on the way to high."""
        for _ in range(30):
            middle = (low + high) / 2
            low, high = (middle, high) if test(middle) else (low, middle)
        return (low + high) / 2

    for u, v, z, wanted in (
        (0, 60, 20.8, "white_panel"), (0, 60, 24, "grey_panel"), (0, 60, 28.2, "clear_glass"), (0, 60, 30, "white_panel"),
        (20, 100, 3, "dark_gap"), (20, 100, 7.8, "white_panel"), (20, 100, 10, "coated_glass"), (20, 100, 14, "white_panel"), (20, 100, 16.5, "dark_gap"),
        (-20, 100, 16.5, "coated_glass"), (10, 100, 16.5, "coated_glass"), (-85, 100, 16.5, "dark_gap"), (85, 100, 16.5, "dark_gap"),
        (0, 60, 36.5, "coated_glass"), (-72.5, 60, 24.5, "clear_glass"), (64.5, 60, 28, "clear_glass"),
    ):  # fmt: skip
        found = west(u, z, v)[1]
        report.at_least(f"ray west at u {u}, height {z}: {found}, wanted {wanted}", int(found == wanted), 1)

    for u, name, heights in (
        (-96, "offices north", (19.9, 21.7, 27.0, 27.2, 29.2)),
        (9, "offices middle", (19.9, 21.7, 27.0, 27.2, 29.2)),
        (88, "offices south", (19.9, 21.7, 27.0, 27.2, 29.2)),
        (20.5, "terrace middle", (7.0, 8.5, 12.6, 15.2, 17.85)),
        (-85, "terrace north", (7.0, 8.5, 12.6, 15.2, 17.85)),
        (85, "terrace south", (7.0, 8.5, 12.6, 15.2, 17.85)),
        (-72.5, "north core slot", (22.45, 22.75, 26.35, 26.65, 30.25, 30.55, 36.0)),
        (64.5, "south core slot", (22.45, 22.75, 26.35, 26.65, 30.25, 30.55, 36.0)),
    ):
        for z in heights:
            below, above = west(u, z - 0.08)[1], west(u, z + 0.08)[1]
            if below == above:
                report.near(f"{name}: no band edge at, m", 0, z, 0)
                continue
            report.near(
                f"{name}: band edge {below} to {above}, m", edge(lambda h, b=below, x=u: west(x, h)[1] == b, z - 0.08, z + 0.08), z, 0.10
            )

    for z, middle, material, ends in (
        (28.2, -96, "clear_glass", (-105, -87)), (28.2, 0, "clear_glass", (-62, 55)), (28.2, 88, "clear_glass", (79, 97)),
        (24.0, -96, "grey_panel", (-105, -87)), (24.0, 0, "grey_panel", (-62, 55)), (24.0, 88, "grey_panel", (79, 97)),
        (33.0, -72.5, "clear_glass", (-74.3, -70.7)), (33.0, 64.5, "clear_glass", (62.7, 66.3)), (10.0, 0, "coated_glass", (-104, 100)),
    ):  # fmt: skip
        for end in ends:
            away = end + (1 if end > middle else -1)
            found = edge(lambda u, m=material, h=z: west(u, h)[1] == m, end - (1 if end > middle else -1), away)
            report.size(f"{material} at height {z} ends at u", found, end)
    for u, out in ((-200, 1), (200, -1)):
        strip = [v for v in np.arange(9.05, 38.4, 0.1) if probe.hit((u, v, 28.5), (out, 0, 0))[1] == "clear_glass"]
        if strip:  # the slot's white box and station roof stay below 27.8 m
            report.near(f"end wall strip seen from u {u}, least v", strip[0], 11, 0.15)
            report.near(f"end wall strip seen from u {u}, most v", strip[-1], 37, 0.15)
    report.size("grey field, set back, m", west(0, 20.8)[0] - west(0, 24)[0], 0.15)
    report.size("recess under the offices, set back, m", west(10, 20.8)[0] - west(10, 19.4)[0], 0.6)
    report.size("shadow strip, set back, m", west(-4, 14)[0] - west(-4, 16.5)[0], 2.0)
    report.size("open yard under the terrace, set back, m", west(-12, 7.8)[0] - west(-12, 3)[0], 6.0)
    report.size("core stands forward of the offices, m", west(-77, 25)[0] - west(-83, 25)[0], 7.0)
    # The share of the glass that is lit, from the panes the texture coordinates pick.
    p, s = probe.glb.corners, probe.glb.uvs[:, :, 0].mean(1) % 1
    for name, material, v, z, unlit, target in (
        ("office strip", "clear_glass", (38, 38.4), (27.2, 29.2), 0.5, OFFICE_LIT),
        ("terrace glass", "coated_glass", (45, 80), (8.5, 12.6), 0.8, TERRACE_LIT),
    ):
        middle = p.mean(1)
        chosen = (probe.glb.material == probe.glb.material_named(material)) & (middle[:, 1] > v[0]) & (middle[:, 1] < v[1]) & (middle[:, 2] > z[0]) & (middle[:, 2] < z[1])  # fmt: skip
        area = measure.areas(probe.glb)
        report.near(f"{name}, share lit at night", area[chosen & (s < unlit)].sum() / area[chosen].sum(), target, 0.05)
    along = np.arange(-104, 96, 0.05)
    glazed = [west(u, 16.5)[1] == "coated_glass" for u in along]
    report.near("glass patches in the shadow strip", sum(b and not a for a, b in pairwise(glazed)), len(SHADOW_GLASS), 0)
    found = [along[i] for i in range(1, len(along)) if glazed[i] != glazed[i - 1]]
    for seen, end in zip(found, (end for part in SHADOW_GLASS for end in part)):
        report.near("shadow strip: a glass patch ends at u", seen, end, 1.5)
    # The recess under the offices, from between its wall and the terrace's boxes.
    dark = [west(u, 19.0, 39.5)[1] == "dark_gap" for u in np.arange(-111, 102, 0.05)]
    found = [np.arange(-111, 102, 0.05)[i] for i in range(1, len(dark)) if dark[i] != dark[i - 1]]
    report.near("recess under the offices: ends of dark runs", len(found), 2 * len(RECESS_DARK), 0)
    for seen, end in zip(found, (end for part in RECESS_DARK for end in part)):
        report.near("recess under the offices: a dark run ends at u", seen, end, 0.10)
    for u in (-60, -40, -5, 10, 40, 50):
        point, name, t = probe.hit((u, terrace_edge(u) - 2.8, 5), (0, 0, -1))
        report.near(f"floor of the open yard at u {u}, {name}, m", point[2], YARD_FLOOR, 0.01)
        report.near(f"floor of the open yard at u {u}: {name}, wanted dark_gap", int(name == "dark_gap"), 1, 0)
        report.near(f"floor of the open yard at u {u}: shade", float(probe.glb.colours[t].mean()), YARD_FLOOR_SHADE, 0.01)
        front, name, _ = probe.hit((u, 100, 0.2), (0, -1, 0))
        report.near(f"floor of the open yard at u {u}: reaches out to the curve, v", front[1], float(terrace_edge(u)), 0.10)
        report.near(f"floor of the open yard at u {u}: front face {name}, wanted dark_gap", int(name == "dark_gap"), 1, 0)
    # Columns, uprights and rails are counted along a level or upright line of rays.
    seen = [west(u, 3)[1] == "concrete" for u in np.arange(-61, 51, 0.05)]
    report.near("terrace columns", sum(b and not a for a, b in pairwise(seen)), 6, 0)
    seen = [probe.hit((u, 8.5, 34.7), (0, -1, 0))[1] == "white_steel" for u in np.arange(-111, 102, 0.05)]
    report.near("uprights on the glass strip", sum(b and not a for a, b in pairwise(seen)), 35, 0)
    for u, rail in ((-66, 34.1), (-66, 36.9), (0, 34.1), (0, 36.9), (60, 34.1), (60, 36.9)):
        report.near(f"level rail at u {u}, height {rail}", int(probe.hit((u, 8.5, rail), (0, -1, 0))[1] == "white_steel"), 1, 0)


# ================================================================ stills
NOON = (AXIS - 180, 52)
EVENING = (AXIS - 245, 38)  # the west front in the sun
MORNING = (AXIS - 105, 32)  # the east side in the sun
LOW_EVENING = (AXIS - 245.3, 28.5)  # the sun of 23 September at 16:34, as in the app's evening stills
PHOTO = ((-550.7, 928.8, 74.0), -42.24, -5.705, -1.346, 4270.6, (4304, 2870))  # solved from the photo of 9 September 2025
CAB = {"eye": (108.5, 473.6, 63.5), "target": (0, 20, 28), "light": MORNING, "exposure": -0.7}
VIEWS = {
    "itb_1_cab": {**CAB, "size": (1920, 1080)},
    "itb_1_cab_zoom": {**CAB, "view": 15, "size": (1920, 1080)},
    "itb_1_night": {**CAB, "size": (1920, 1080), "night": True, "exposure": 0},
    "itb_1_night_zoom": {**CAB, "view": 15, "size": (1920, 1080), "night": True, "exposure": 0},
    "itb_2_photo": {**views.photo(*PHOTO, crop=(2650, 1080, 3950, 1420)), "overcast": True},
    "itb_3_plan": {"eye": (0, 20, 300), "yaw": 90, "pitch": -90, "flat": 380, "size": (1176, 805)},
    "itb_4_west": {"eye": (-120, -260, 45), "target": (0, -45, 25), "view": 75, "size": (1920, 1080), "light": EVENING, "exposure": -0.7},
    "itb_4_night": {"eye": (-120, -260, 45), "target": (0, -45, 25), "view": 75, "size": (1920, 1080), "night": True},
    # From the brief's eye for view 9 the north slot hides the near half. This one stands on the road, as cm0.jpg does.
    "itb_9w_road": {"eye": (-110, -80, 15.2), "target": (-15, -47, 27), "view": 70, "size": (1600, 900), "light": EVENING, "exposure": -0.7},  # fmt: skip
    "itb_13_head": {"eye": (-76, -72, 27), "target": (-85, -48.5, 32.5), "view": 50, "size": (1200, 900), "light": EVENING, "exposure": -0.7},  # fmt: skip
    "itb_9_night": {"eye": (-125, -75, 15), "target": (0, -47, 30), "view": 70, "size": (1600, 900), "night": True},
    "itb_6u_up": {"eye": (-122, -32, 26), "target": (-121.5, -26, 34), "view": 85, "size": (1200, 900), "light": MORNING, "exposure": -0.7},
    "itb_4c_letters": {"eye": (-12, -120, 24), "target": (-10, -45, 28), "view": 62, "size": (1600, 700), "light": EVENING, "exposure": -0.7},  # fmt: skip
    "itb_5_roof": {"eye": (-75, -24, 43.5), "target": (10, -20, 38), "view": 70, "size": (1600, 900), "light": NOON, "exposure": -0.7},
    "itb_6_trellis": {"eye": (-113.5, 60, 22), "target": (-118, -40, 28), "view": 70, "size": (1280, 960), "light": MORNING, "exposure": -0.7},  # fmt: skip
    # n3.jpg looks east along the same slot, so the brief's eye for view 6 cannot match it: this one does.
    "itb_6w_trellis": {"eye": (-113.5, -80, 22), "target": (-119, 0, 29), "view": 70, "size": (1280, 960), "light": MORNING, "exposure": -0.7},  # fmt: skip
    "itb_6w_night": {"eye": (-113.5, -80, 22), "target": (-119, 0, 29), "view": 70, "size": (1280, 960), "night": True},
    "itb_9_front": {"eye": (-125, -75, 15), "target": (0, -47, 30), "view": 70, "size": (1600, 900), "light": EVENING, "exposure": -0.7},
    "itb_7_air": {"eye": (150, 420, 190), "target": (0, 10, 25), "view": 35, "size": (1600, 900), "light": MORNING, "exposure": -0.7},
    "itb_10_east_close": {"eye": (45, 128, 32), "target": (-8, 38, 21), "size": (1600, 900), "light": MORNING, "exposure": -0.7},
    # The same place as the app's still 27, and the open yard from the road before it.
    "itb_11_east": {"eye": (0, 329.7, 45), "target": (0, 0, 20.2), "view": 50, "size": (1600, 900), "light": MORNING, "exposure": -0.7},
    "itb_12_yard": {"eye": (-40, 90, 4), "target": (-5, 48, 5), "view": 60, "size": (1400, 800), "light": MORNING, "exposure": -0.7},
    # The open yard's floor and the tops, in the app's evening light: close, from its still 66 and from the cab.
    "itb_14_floor": {"eye": (-25, 92, 9), "target": (-10, 50, 1.5), "view": 50, "size": (1600, 900), "light": LOW_EVENING, "exposure": 1.0},
    "itb_15_east_evening": {"eye": (0, 329.7, 45), "target": (0, 0, 20.2), "view": 50, "size": (1600, 900), "light": LOW_EVENING, "exposure": -0.7},  # fmt: skip
    "itb_16_cab_evening": {**CAB, "view": 40, "size": (1920, 1080), "light": LOW_EVENING},
    "itb_8_across_field": {"eye": (0, 3000, 20), "target": (0, 0, 25), "view": 8, "size": (1600, 500), "silhouette": True},
}


def render(path, out, wanted, samples):
    views.clear_scene()
    views.load(path)
    views.ground()
    # The heads of Boarding Areas G and A, as the app draws them (dossier).
    views.block("G", [(-173, -49), (-135.6, -49), (-135.6, 98), (-173, 98)], 25)
    views.block("A", [(125.1, -49), (165, -49), (165, 98), (125.1, 98)], 25)
    views.settings(samples)
    for name, view in VIEWS.items():
        if "all" in wanted or any(name.startswith(w) for w in wanted):
            views.still(out / f"{name}.png", view, NOON)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--install", action="store_true")
    parser.add_argument("--views", default="")
    parser.add_argument("--samples", type=int, default=96)
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLB already in --out")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    out = wanted.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    path = out / ENTRY["modelFile"]
    if not wanted.no_build:
        views.clear_scene()
        glb.export([build()], path)
    report = measure_terminal(path, out / "international-terminal_measures.json")
    if wanted.views:
        render(path, out, wanted.views.split(","), wanted.samples)
    if wanted.install:
        if report.failed:
            raise SystemExit("not installed: a measure failed")
        manifest.install(REPO / "src-tauri" / "mods" / "tc3d-scenery" / "KSFO", "KSFO", path, ENTRY)
    if report.failed:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
