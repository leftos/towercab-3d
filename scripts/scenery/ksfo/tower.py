"""KSFO control tower: the 2016 torch-shaped tower between Terminals 1 and 2.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    blender --background --factory-startup --python-exit-code 1 --python scripts/scenery/ksfo/tower.py -- --out .tmp/scenery/ksfo

    --out DIR      where the GLB, tower_measures.json and any stills go
    --install      also copy the GLB into the mod folder and put its entry in manifest.json
    --views a,b    also render these stills, or "all"

How it is put together, from the ground up: the shell is one closed shape (skin,
notch, ribbon, crown deck); the cab stands in it as a second; the roof slab sits on
the cab as a third. Small closed shapes stand on those, and two blocks close the
ground: the plain base building round the shaft, and the piece of Terminal 2 this model removes, in glass.
The GLB is then read back from disk and measured against the targets below.

Axes: metres, Z up, the shell's axis at ground level is the origin. +X points to
compass bearing 118, the airfield side, so a bearing b lies at 118 - b degrees
anticlockwise from +X. The glass ribbon is on -X.

Sources in the comments: "brief" is docs/modelling/briefs/ksfo-tower.md, "dossier" is
docs/modelling/dossiers/ksfo.md. There, L is lidar, P is a published figure, F is a
photo, J and A are the photos of June and August 2025, and D is the dusk photo of April 2018.
"""

import argparse
import bisect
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
from common.mesh import GROUND_ROWS, Solid, ball, inset, inside, prism, relief, to_object
from common.textures import blank, blend, line, rgb, to_linear, to_srgb

# ---------------------------------------------------------------- where it stands
AXIS = 118  # bearing of +X: from the shell's axis to the cab's (dossier, L)
LATITUDE, LONGITUDE = 37.615903, -122.383819  # shell axis at ground (dossier, L)
# The app stands the camera on the field elevation, which is 1.0 m above its terrain at the tower. The model
# stands on the terrain, so a height of 62 in the manifest puts the eye 63 m above the model's ground.
EYE = {"lat": 37.615878, "lon": -122.383762, "height": 62, "heading": 118}  # brief: over the cab's centre
EYE_HEIGHT = EYE["height"] + 1.0
REPLACES = ["way/462265110", "way/554547693"]  # OSM's shell and cab cylinders (dossier)
REMOVES = ["way/550704745"]  # the old tower on Terminal 2, demolished (dossier)

# ---------------------------------------------------------------- shell
SKIRT = -3.0  # look guide, section 8
# Height and diameter: L up to 26 m, then the outline in A and in the front photo of the airfield
# side, both scaled by the lidar's crown and cab roof. They agree within 0.2 m.
SHELL = [(14, 10.9), (20.4, 10.35), (26, 10.0), (30, 10.2), (35, 11.0), (40, 12.4), (45, 14.35), (50, 17.0), (55, 20.05), (60.27, 24.1)]
CROWN_HEIGHT = 60.27  # rim plane over the shell's axis (L: a plane through 905 returns)
CROWN_TILT = 4.5  # degrees, high at bearing 118 (brief; L gives 5.0)
TILT_STARTS = 41.0  # the shell's shape takes up the tilt from here (chosen: spreads it too thin to see)

# ---------------------------------------------------------------- skin
PANELS = 60  # round a full circle (J: 60 joints measured, 6.0 degrees apart)
RING = 2.49  # height of a ring of panels (L: two marked joints, six rings apart, at 44.5 and 29.5 m)
SLOT_TOP = 56.95  # rings are counted down from here (L: five rings above 44.5 m; J, A and F agree)
SHORT_RING = 59.2  # one joint between the slot tops and the rim (J)
JOINT_BEARING = 2.9  # a joint crosses SLOT_TOP here (J)
SLOTS = [342, 6, 36, 60, 90, 120, 150, 174, 204]  # bearings of their tops (brief, from J, F and D); each takes the nearest panel
SLOT_RINGS = 3  # so they end at 49.5 m (J, A)
WINDOWED = [342, 6]  # these end in a window one ring high (J)
LONG_SLOT_BELOW, LONG_SLOT_RINGS, LONG_SLOT_BEARING = 6, 7, 93  # brief and F: from ring 6 (42.0 m) to 24.6 m, two panels wide
SLOT_DEPTH = 0.10  # brief
PLAIN_BELOW = SLOT_TOP - 22 * RING  # 2.2 m: no joints on the foot (look guide: first 0.5 m plain; this is a ring joint)

# ---------------------------------------------------------------- notch
# Height and half the opening, degrees either side of bearing 298 (L at 29.5, 44.5 m and the crown; A between).
OPENING = [(26, 24.0), (31, 24.6), (35, 26.6), (40, 30.0), (45, 33.0), (50, 34.5), (55, 35.7), (60.27, 37.0)]
# Height and the glass's distance from the axis: upright on the shaft, leaning out with the flare
# (L at 17 to 30 m, 44.5 m and the crown; J and A between). Every pane is flat.
RIBBON_OUT = [(29.5, 4.20), (44.5, 4.50), (50, 4.78), (54.5, 5.15), (60.27, 5.75)]
# Height and half width of the glass (A and J, checked by L at 29.5 and 44.5 m).
RIBBON = [(14.0, 1.40), (29.3, 1.45), (34.3, 1.54), (39.4, 1.71), (44.4, 2.00), (49.3, 2.43), (54.4, 2.95), (60.27, 3.6)]
REVEAL = 0.15  # dark strip between glass and cheek (J)
COPING = 60.0  # pale strip along the top of the glass, up to the rim (J)
CHEEK_RIBS_BELOW = 58.4  # plain sheet above, ribs below (J)

# ---------------------------------------------------------------- crown (L throughout)
PARAPET = 0.70  # width of the rim's top
DECK_DROP = 1.50  # the two landside lobes lie this far below the rim
BRIDGE_HALF_WIDTH, BRIDGE_RISE = 3.5, 0.80  # the strip from the ribbon to the cab, level with the rim, then rising
KERB_WIDTH, KERB_HEIGHT = 0.15, 0.12  # along both long sides of the strip (brief)
BRIDGE_PANEL = 1.17  # width of a panel on the strip; its length is a ring's height (brief)
POSTS = [(-4.5, 7.4), (-4.5, -7.4)]
POST_TOP, POST_WIDTH = 61.8, 0.25  # 1.8 m above the rim beside it (brief, A, J)
PLANT = [(-1.5, 7.35, 4.2, 1.1, 0.95), (3.5, 7.35, 4.0, 0.9, 0.60)]  # x, y, length, width, height; both lobes
PLANT_LID, PLANT_LIP, PLANT_FOOT = 0.06, 0.05, 0.12  # lid thickness, how far it passes the walls, plain foot (brief)
PLANT_BLADE = 0.10  # height of a louvre blade and its gap (brief)

# ---------------------------------------------------------------- cab
CAB_OFFSET = 5.6  # brief, L
DRUM_RADIUS, DRUM_ROUND, SILL = 5.40, 61.9, 62.3  # brief, F; round up to 61.9 m, then changing to the glass's corners
PANES, LEAN = 24, 25.0  # P
CAB_RIM, CAB_RIM_RADIUS = 66.9, 7.7  # rim height over the cab's axis; L
CAB_SLOPE = (67.5 - 66.3) / 15.4  # L
WINDOW_HEAD = 64.8  # level, though the roof tilts (J, A and F): each pane is 2.76 m along its lean (P: 2.7)
FASCIA_FOOT_RADIUS = 6.68  # so the fascia runs in by 1.02 m (brief: about 1.1, F), clear of the leaning glass
FASCIA_PANELS = 42  # J: joints 8.7 degrees apart
ROOF_DECK, ROOF_PARAPET = 65.8, 0.35  # L; width chosen

# ---------------------------------------------------------------- on the cab roof
# Bearing and distance from the cab's axis, and the height of the top (brief, solved from J, A and D).
MASTS = [(b, r, 71.1) for b, r in ((42, 5.0), (90, 4.7), (152, 5.0), (194, 5.4), (238, 5.3), (271, 5.7), (325, 5.8), (354, 5.1))]
WHIPS = [(20, 5.2, 69.4), (35, 5.5, 70.6), (256, 6.1, 69.2), (338, 5.5, 70.3)]
ROOF_BOX = (321, 6.6, 68.1)
CAMERAS = [(300, 6.7, 67.4), (334, 6.3, 67.5)]
DOMES = [(46, 5.8, 69.5), (268, 6.1, 68.4)]
MAST_WIDTH, WHIP_WIDTH, POLE_WIDTH, DOME_SIZE = 0.10, 0.05, 0.06, 0.30
BOX_SIZE, CAMERA_SIZE = (0.25, 0.15, 0.60), (0.45, 0.20, 0.22)  # outward, across, height
LAMP_BEARINGS = [218, 38]  # the first is lit in D, the second an estimate opposite it (brief)
LAMP_OUT, LAMP_SIZE, LAMP_ABOVE_RIM, LAMP_STUB = 7.5, 0.5, 0.30, 0.10  # brief: from the cab's axis; its centre above the rim

# ---------------------------------------------------------------- the two blocks (brief)
# X and Y, anticlockwise from above. The app draws nothing on this ground, though OSM has an outline there.
BASE_BUILDING, BASE_ROOF = [(-18.3, -31.5), (12.8, -30.9), (11.9, 19.7), (-18.3, 19.7)], 14.5
BASE_WINDOW_Y, BASE_WINDOW_Z, BASE_WINDOW_DEPTH, BASE_WINDOW_BAYS = (-12.0, 3.5), (9.5, 14.0), 0.15, 6
TERMINAL_2 = [(-52, 146.2), (-46.8, 141.2), (-35.5, 129.8), (-36.9, 128.4), (-26.4, 117.9), (-24.6, 119.7), (-12.8, 107.9), (-8.6, 103.8), (-4.7, 107.7), (5, 117.5), (-38.6, 159.8), (-45, 153.4), (-48.3, 149.9)]  # fmt: skip
TERMINAL_2_ROOF, TERMINAL_2_GAP = 19.0, 0.10  # moved in, so that no wall shares a plane with the blocks beside it
BLOCK_PARAPET, BLOCK_COURSE, BLOCK_PLAIN = 0.3, 1.2, 0.6  # width and height; height of a course; no joint below this
BLOCK_FOOT = SKIRT - 0.03  # the shell ends inside the base building: their undersides must not share a plane
WALL, WALL_JOINT = "#B9BDBF", 0.92

# ---------------------------------------------------------------- the Terminal 2 block's walls
# The curtain wall that the app draws on the OSM buildings either side (docs/modelling/briefs/ksfo-three-corrections.md).
GRID_LEAST = 4.0  # a shorter wall stays plain
GRID_FOOT, GRID_HEAD, GRID_ROWS = 0.5, 17.8, 5  # between a plain skirt and a plain fascia
PIER, FIN, FIN_EVERY, BAY = 0.6, 0.5, 7, 1.6  # widths; bays between two fins; the width a bay comes nearest to
PANE_SIDE, PANE_END, PANE_UPRIGHT, PANE_BAR = 0.05, 0.08, 0.04, "#A9ACAE"  # half bars round the edge, one bar in the middle
PANE_FOOT_COLOUR, PANE_HEAD_COLOUR = "#444340", "#575652"
WARM, NEUTRAL, COOL = (1.0, 0.70, 0.40), (1.0, 0.84, 0.64), (0.82, 0.88, 1.0)  # look guide, section 7
# Light at night, its level and the share of panes. The first is dark; like levels lie side by side on the sheet.
PANE_KINDS = [
    (COOL, 0.0, 0.15), (WARM, 0.40, 0.08), (NEUTRAL, 0.40, 0.17), (COOL, 0.40, 0.175),
    (COOL, 0.65, 0.175), (NEUTRAL, 0.65, 0.17), (WARM, 0.65, 0.08),
]  # fmt: skip

# ---------------------------------------------------------------- texture sheet
# "Trim" holds one strip per surface. Along it, one tile is one ring of the shell (2.6 m)
# except on glass, where it runs once from sill to head. Rows are pixels from the bottom.
# The upper half holds the Terminal 2 block's panes: foot to head along the sheet, one bay up it.
TRIM_WIDTH, TRIM_HEIGHT, TRIM_LOWER = 512, 2048, 1024
PANE_TILE, PANE_GUTTER = 112, 16
STRIPS = {
    "ribbon": (0, 500),
    "ribs": (512, 560),
    "sheet": (572, 604),
    "louvre": (616, 664),
    "dark": (676, 716),
    "cab glass": (728, 856),
    "slot glass": (868, 932),
    "base glass": (944, 1008),  # one bay of the base building's window
}
PANE_STARTS = [TRIM_LOWER + PANE_GUTTER // 2 + (PANE_TILE + PANE_GUTTER) * kind for kind in range(len(PANE_KINDS))]
STRIPS |= {f"pane {kind}": (start, start + PANE_TILE) for kind, start in enumerate(PANE_STARTS)}
RIBBON_ACROSS = 7.2  # metres of ribbon that its strip holds
DARK = "#3A3C3E"
BLADE, LOUVRE_BLADES = "#6B7075", 26  # brief; blades to a tile
GLASS_SILL, GLASS_HEAD = "#0E2229", "#14333D"  # the green-blue of the photos (brief)
CAB_GLOW = [(0.044, 0.041, 0.038), (0.030, 0.028, 0.026)]  # linear, at the sill and at the head (brief)
SLOT_GLOW = (0.10, 0.085, 0.06)  # linear, even: one is faintly lit in the front's dusk photo (brief)
BASE_GLOW = 0.30 * np.array([1.0, 0.84, 0.64])  # brief
SHELL_ROUGHNESS, SHELL_REFLECTION = 0.35, 3.0  # brief: a highlight without chrome
MATT = 0.85  # level surfaces: glossier ones go white in a low sun (look guide, section 3)

rng, pane_rng = np.random.default_rng(118), np.random.default_rng(462)


# ================================================================ curves
class Curve:
    """A smooth curve (cubic spline) through points. It starts level, and is constant before the first."""

    def __init__(self, points):
        self.x, self.y = (np.array(c, float) for c in zip(*points))
        n, gap, rise = len(points), np.diff(self.x), np.diff(self.y)
        a, b = np.zeros((n, n)), np.zeros(n)
        a[0, 0], a[0, 1], b[0] = 2 * gap[0], gap[0], 6 * rise[0] / gap[0]
        a[-1, -1] = 1
        for i in range(1, n - 1):
            a[i, i - 1 : i + 2] = gap[i - 1], 2 * (gap[i - 1] + gap[i]), gap[i]
            b[i] = 6 * (rise[i] / gap[i] - rise[i - 1] / gap[i - 1])
        self.bend = np.linalg.solve(a, b)

    def __call__(self, x):
        x = min(max(x, self.x[0]), self.x[-1])
        i = min(int(np.searchsorted(self.x, x, "right")) - 1, len(self.x) - 2)
        gap = self.x[i + 1] - self.x[i]
        s, t = (self.x[i + 1] - x) / gap, (x - self.x[i]) / gap
        curve = (s**3 - s) * self.bend[i] + (t**3 - t) * self.bend[i + 1]
        return s * self.y[i] + t * self.y[i + 1] + curve * gap * gap / 6


def ease(x):
    x = min(max(x, 0.0), 1.0)
    return x * x * (3 - 2 * x)


shell_diameter = Curve(SHELL)
notch_half_opening = Curve(OPENING)
ribbon_distance = Curve(RIBBON_OUT)
ribbon_half_width = Curve(RIBBON)
CROWN_SLOPE = math.tan(math.radians(CROWN_TILT))
CROWN_RADIUS = SHELL[-1][1] / 2


def crown_plane(x):
    """Height of the tilted plane that the crown's rim lies in."""
    return CROWN_HEIGHT + CROWN_SLOPE * x


def level_tilt(level):
    """How far a joint at this level follows the crown's tilt: only above the slots."""
    return ease((level - SLOT_TOP) / (CROWN_HEIGHT - SLOT_TOP))


# ================================================================ the skin
# A point on the skin is named by its turn (degrees from +X) and its level: the height of its
# joint, before the top two rings tilt. A "column" counts panels, and leans as the joints do.
LEAN_PER_METRE = 360 / PANELS / RING  # one panel for each ring, 2.41 degrees a metre (J, F)


def joint_height(turn, level):
    return level + level_tilt(level) * CROWN_SLOPE * CROWN_RADIUS * math.cos(math.radians(turn))


def column_at(turn, level):
    return (turn - (AXIS - JOINT_BEARING) - LEAN_PER_METRE * (joint_height(turn, level) - SLOT_TOP)) * PANELS / 360


def turn_at(column, level):
    turn = AXIS - JOINT_BEARING + 360 / PANELS * column
    for _ in range(12 if level > SLOT_TOP else 1):  # the height depends a little on the turn: close in on it
        turn += (column - column_at(turn, level)) * 360 / PANELS
    return turn


def skin(turn, level):
    c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
    z = joint_height(turn, level)
    lifted = ease((z - TILT_STARTS) / (CROWN_HEIGHT - TILT_STARTS)) * CROWN_SLOPE * CROWN_RADIUS * c
    r = shell_diameter(z - lifted) / 2
    return np.array([r * c, r * s, z])


def across(surface, a, b, step_a, step_b):
    """The outward normal of a surface of two parameters."""
    along_a = surface(a + step_a, b) - surface(a - step_a, b)
    along_b = surface(a, b + step_b) - surface(a, b - step_b)
    n = np.cross(along_a, along_b)
    return n / np.linalg.norm(n)


def skin_normal(turn, level):
    return across(skin, turn, min(level, CROWN_HEIGHT - 0.01), 0.05, 0.01)


def notch_edge(level):
    """Half the notch's opening, as the turn where the skin ends."""
    return 180 - notch_half_opening(level)


def ring_number(level):
    """Rings counted from the slot tops: whole numbers are ring joints."""
    if level <= SLOT_TOP:
        return (level - SLOT_TOP) / RING
    if level <= SHORT_RING:
        return (level - SLOT_TOP) / (SHORT_RING - SLOT_TOP)
    return 1 + (level - SHORT_RING) / (CROWN_HEIGHT - SHORT_RING)


def ribbon_row(level):
    """Two rows of glass to a ring; above the slots, two rows to the coping."""
    if level <= SLOT_TOP:
        return (level - SLOT_TOP) / RING
    return (level - SLOT_TOP) / (COPING - SLOT_TOP)


ROW_ABOVE = (SLOT_TOP + COPING) / 2


def levels():
    """Every row of points up the shell: closest where the flare bends most."""
    foot = [SKIRT, 0.0, 0.15, 0.30, 1.40]
    joints = [SLOT_TOP - RING * k for k in range(22, 0, -1)]
    rows = []
    for joint in joints:
        parts = 4 if joint > 41 else 2
        rows += [joint + RING * i / parts for i in range(parts)]
    return foot + rows + [SLOT_TOP, 57.8, ROW_ABOVE, SHORT_RING, 59.6, COPING, CROWN_HEIGHT]


LEVELS = levels()
PANE_LINES = (
    [l for l in LEVELS if l < PLAIN_BELOW - 1e-6] + [SLOT_TOP - RING / 2 * k for k in range(44, -1, -1)] + [ROW_ABOVE, COPING, CROWN_HEIGHT]
)


def ground_shade(z):
    """Contact darkening at the ground, as the OSM walls have it (look guide, section 8)."""
    return (0.84 + 0.16 * min(max(z / 1.4, 0), 1)) * (0.7 if z < 0.2 else 1.0)


def strip_v(name, part):
    low, high = STRIPS[name]
    return (low + (high - low) * part) / TRIM_HEIGHT


def skin_uv(column, level):
    return (column, ring_number(level)) if level >= PLAIN_BELOW - 1e-6 else (math.floor(column) + 0.5, 0.5)


panel_tones = {}


def panel_tone(column, level):
    """Neighbouring panels differ by up to about 1 L*."""
    key = (math.floor(column + 1e-6), math.floor(ring_number(level) + 1e-6))
    return panel_tones.setdefault(key, 1 - 0.035 * rng.random()) if level > PLAIN_BELOW else 0.98


def slots():
    """(first column, columns, top level, rings, has a window) for every slot."""
    found = []
    for bearing in SLOTS:
        turn = (AXIS - bearing + 180) % 360 - 180
        found.append((math.floor(column_at(turn, SLOT_TOP)), 1, SLOT_TOP, SLOT_RINGS, bearing in WINDOWED))
    top = SLOT_TOP - LONG_SLOT_BELOW * RING
    middle = round(column_at(AXIS - LONG_SLOT_BEARING, top))
    found.append((middle - 1, 2, top, LONG_SLOT_RINGS, False))
    return found


def in_slot(column, level):
    return any(c < column < c + n and top - rings * RING < level < top for c, n, top, rings, _ in slots())


def clip(cell, keep):
    """The part of a four-sided cell, as (column, level) points, where keep is positive."""
    values, out = [keep(*p) for p in cell], []
    for i, p in enumerate(cell):
        q, a, b = cell[(i + 1) % len(cell)], values[i], values[(i + 1) % len(cell)]
        if a >= 0:
            out.append(p)
        if (a > 1e-9 and b < -1e-9) or (a < -1e-9 and b > 1e-9):
            out.append(crossing(p, q, keep))
    return out


def crossing(p, q, keep):
    """The point between p and q, as (column, level), where keep changes sign."""
    p, q = (p, q) if keep(*p) > 0 else (q, p)
    for _ in range(48):
        middle = ((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)
        p, q = (middle, q) if keep(*middle) > 0 else (p, middle)
    return p


def add_skin(shell):
    """The panelled skin, cut off along the notch, with the slots left open."""
    for low, high in pairwise(LEVELS):
        middle = (low + high) / 2
        ends = [column_at(side * notch_edge(level), level) for side in (-1, 1) for level in (low, high)]
        for half in range(math.floor(min(ends) * 2), math.ceil(max(ends) * 2)):
            if in_slot(half / 2 + 0.25, middle):
                continue
            cell = [(half / 2, low), (half / 2 + 0.5, low), (half / 2 + 0.5, high), (half / 2, high)]
            cell = clip(cell, lambda c, l: notch_edge(l) - turn_at(c, l))
            cell = clip(cell, lambda c, l: turn_at(c, l) + notch_edge(l)) if cell else cell
            if len(cell) < 3:
                continue
            tone = panel_tone(half / 2 + 0.25, middle)
            add_skin_face(shell, cell, tone)


def add_skin_face(shell, cell, tone):
    points = [skin(turn_at(c, l), l) for c, l in cell]
    normals = [skin_normal(turn_at(c, l), l) for c, l in cell]
    shell.face(points, "panel", [skin_uv(c, l) for c, l in cell], normals, [tone * ground_shade(p[2]) for p in points])


def add_recess(shell, columns, rows, floor, uv):
    """A sunken floor with four walls, under an opening left in the skin."""

    def top(c, l):
        return skin(turn_at(c, l), l)

    def low(c, l):
        return top(c, l) - SLOT_DEPTH * skin_normal(turn_at(c, l), l)

    for c0, c1 in pairwise(columns):
        for l0, l1 in pairwise(rows):
            cell = [(c0, l0), (c1, l0), (c1, l1), (c0, l1)]
            shell.face([low(*p) for p in cell], floor, [uv(*p) for p in cell], [skin_normal(turn_at(*p), p[1]) for p in cell])
    centre = low((columns[0] + columns[-1]) / 2, (rows[0] + rows[-1]) / 2)
    edge = [(c, rows[0]) for c in columns] + [(columns[-1], l) for l in rows[1:]]
    edge += [(c, rows[-1]) for c in columns[-2::-1]] + [(columns[0], l) for l in rows[-2::-1]]
    for a, b in pairwise(edge):
        wall = [top(*a), low(*a), low(*b), top(*b)]
        middle = (columns[0] + columns[-1]) / 2, (a[1] + b[1]) / 2
        level = min(max(middle[1], rows[0] + 0.05), rows[-1] - 0.05)
        shell.face(wall, "dark", [(0.5, strip_v("dark", 0.5))] * 4, facing=low(middle[0], level) - (wall[1] + wall[2]) / 2)
    return centre


def add_slots(shell):
    for first, count, top, rings, windowed in slots():
        foot = top - rings * RING
        columns = [first + i / 2 for i in range(2 * count + 1)]
        rows = [l for l in LEVELS if foot - 1e-6 <= l <= top + 1e-6]
        louvre = [l for l in rows if l >= foot + RING - 1e-6] if windowed else rows

        def louvre_uv(c, l):
            return (ring_number(l), strip_v("louvre", 0.9 - 0.8 * (c - first) / count))

        add_recess(shell, columns, louvre, "dark", louvre_uv)
        if not windowed:
            continue
        # The window: glass sunk inside a flush frame that fills the rest of the panel.
        pane = [l for l in rows if l <= foot + RING + 1e-6]

        def shrink(c, l):
            return first + 0.5 + (c - first - 0.5) * 0.74, foot + RING / 2 + (l - foot - RING / 2) * 0.90

        def glass_uv(c, l):
            return (0.02 + 0.96 * (l - foot) / RING, strip_v("slot glass", 0.95 - 0.9 * (c - first)))

        outer = [(c, pane[0]) for c in columns] + [(columns[-1], l) for l in pane[1:]]
        outer += [(c, pane[-1]) for c in columns[-2::-1]] + [(columns[0], l) for l in pane[-2::-1]]
        for a, b in pairwise(outer):
            add_skin_face(shell, [a, b, shrink(*b), shrink(*a)], 1.0)
        add_recess(shell, [shrink(c, foot)[0] for c in columns], [shrink(first, l)[1] for l in pane], "glass", glass_uv)


# ================================================================ the notch
def pane_line(level):
    """Distance from the axis and height of a line between two rows of glass."""
    z = level
    for _ in range(8):  # its tilt depends a little on the distance: close in on it
        z = level - level_tilt(level) * CROWN_SLOPE * ribbon_distance(z)
    return np.array([ribbon_distance(z), z])


def ribbon_point(y, level):
    """A point on the ribbon. Between two pane lines it is flat."""
    i = min(max(bisect.bisect_right(PANE_LINES, level + 1e-9) - 1, 0), len(PANE_LINES) - 2)
    low, high = PANE_LINES[i], PANE_LINES[i + 1]
    out, z = pane_line(low) + (pane_line(high) - pane_line(low)) * (level - low) / (high - low)
    return np.array([-out, y, z])


def cheek_point(side, part, level):
    """From the skin's edge (part 0) to the dark strip beside the glass (part 1), level all the way."""
    return (1 - part) * skin(side * notch_edge(level), level) + part * ribbon_point(side * (ribbon_half_width(level) + REVEAL), level)


def notch_levels(side):
    """The rows, and every place where an upright joint runs into the notch."""
    found = list(LEVELS)
    for low, high in pairwise(LEVELS):
        a, b = (column_at(side * notch_edge(l), l) * 2 for l in (low, high))
        for joint in range(math.ceil(min(a, b)), math.floor(max(a, b)) + 1):
            if min(abs(joint - a), abs(joint - b)) > 1e-6:
                found.append(crossing((joint / 2, low), (joint / 2, high), lambda c, l: side * turn_at(c, l) - notch_edge(l))[1])
    return sorted(found)


CHEEK_PARTS = [0, 0.5, 0.8, 1]
CHEEK_SHADE = [1.0, 0.96, 0.88, 0.78]  # light reaches the ribbon's corner badly


def add_cheek(shell, side):
    def point(part, level):
        return cheek_point(side, part, level)

    def normal(part, level):
        n = across(point, min(max(part, 0.01), 0.99), min(level, CROWN_HEIGHT - 0.01), 0.01, 0.01)
        return n if n[1] * side < 0 else -n

    rows = notch_levels(side)
    for low, high in pairwise(rows):
        strip = "ribs" if PLAIN_BELOW - 1e-6 <= low < CHEEK_RIBS_BELOW - 1e-6 else "sheet"

        def uv(part, level):
            # Turning the sheet over for one side keeps it from being mirrored.
            return ((level - SLOT_TOP) / RING if strip == "ribs" else 0.25, strip_v(strip, 0.5 + side * (part - 0.5) * 0.8))

        for i in range(3):
            cell = [(CHEEK_PARTS[i], low), (CHEEK_PARTS[i + 1], low), (CHEEK_PARTS[i + 1], high), (CHEEK_PARTS[i], high)]
            shades = [CHEEK_SHADE[i], CHEEK_SHADE[i + 1], CHEEK_SHADE[i + 1], CHEEK_SHADE[i]]
            points = [point(*p) for p in cell]
            shades = [s * ground_shade(p[2]) for s, p in zip(shades, points)]
            shell.face(points, "cheek", [uv(*p) for p in cell], [normal(*p) for p in cell], shades, facing=(0, -side, 0))


def add_ribbon(shell):
    facing = (-1, 0, 0)
    for side in (-1, 1):
        rows = notch_levels(side)
        for low, high in pairwise(rows):
            edge = [(ribbon_half_width(l), l) for l in (low, high)]
            strip = [edge[0], (edge[0][0] + REVEAL, low), (edge[1][0] + REVEAL, high), edge[1]]
            points = [ribbon_point(side * y, l) for y, l in strip]
            shades = [ground_shade(p[2]) for p in points]
            shell.face(points, "dark", [(0.5, strip_v("dark", 0.5))] * 4, None, shades, facing)
        for low, high in pairwise(PANE_LINES):
            tone = 1 - 0.07 * rng.random()  # panes differ by up to 3 L*
            plain, coping = low < PLAIN_BELOW - 1e-6, low >= COPING - 1e-6
            start, stop = (0, 0.5) if plain else (ribbon_row(low), ribbon_row(high))
            foot, head = pane_line(low)[1], pane_line(high)[1]

            def uv(point, start=start, stop=stop, foot=foot, head=head, plain=plain, coping=coping):
                if coping:
                    return (0.5, 0.5)
                part = 0.5 if plain else (point[2] - foot) / (head - foot)
                return (start + (stop - start) * part, strip_v("ribbon", 0.5 + point[1] / RIBBON_ACROSS))

            def shade(point, tone=tone):
                return tone * ground_shade(point[2])

            outer = [ribbon_point(side * ribbon_half_width(l), l) for l in rows if low - 1e-6 <= l <= high + 1e-6]
            middle = [ribbon_point(0, low), ribbon_point(0, high)]
            out, up = np.subtract(pane_line(high), pane_line(low))
            normal = np.array([-up, 0, -out]) / math.hypot(up, out)
            shell.strip(outer, middle, "panel" if coping else "ribbon", facing, uv, normal, shade)


# ================================================================ the crown
def outline(level):
    """The shell's outline at its foot or its rim, anticlockwise from above."""
    ends = [column_at(side * notch_edge(level), level) for side in (-1, 1)]
    columns = [ends[0], *(h / 2 for h in range(math.floor(ends[0] * 2) + 1, math.ceil(ends[1] * 2))), ends[1]]
    around = [skin(turn_at(c, level), level) for c in columns]
    half = ribbon_half_width(level)
    back = [cheek_point(1, p, level) for p in CHEEK_PARTS[1:]]
    back += [ribbon_point(y, level) for y in (half, 0, -half)]
    back += [cheek_point(-1, p, level) for p in CHEEK_PARTS[:0:-1]]
    return around + back


def meet(p, d, q, e):
    """Where two lines cross, seen from above: p along d and q along e."""
    t = np.linalg.solve(np.column_stack([d, -np.asarray(e)]), np.asarray(q) - p)
    return p + t[0] * np.asarray(d)


def parapet_inside():
    """The inner edge of the rim: the outline moved in by the parapet's width."""
    r = CROWN_RADIUS - PARAPET
    tip, corner = (cheek_point(1, part, CROWN_HEIGHT)[:2] for part in (0, 1))
    along = (corner - tip) / np.linalg.norm(corner - tip)
    start = tip + PARAPET * np.array([-along[1], along[0]])
    back = meet(start, along, np.array([corner[0] + PARAPET, 0.0]), np.array([0.0, 1.0]))
    reach = -(start @ along) - math.sqrt((start @ along) ** 2 - start @ start + r * r)
    first = start + reach * along
    limit = math.degrees(math.atan2(first[1], first[0]))
    arc = [(r * math.cos(math.radians(t)), r * math.sin(math.radians(t))) for t in np.linspace(-limit, limit, 96)]
    cheek = [first + (back - first) * p for p in (0.33, 0.66)]
    half = [*cheek, back]
    return arc + [tuple(p) for p in half] + [(back[0], 0.0)] + [(p[0], -p[1]) for p in half[::-1]]


def deck_height(x, y=0.0):
    return crown_plane(x) - DECK_DROP


def add_crown(shell):
    rim, inner = outline(CROWN_HEIGHT), parapet_inside()
    shell.flat(rim, lambda x, y: crown_plane(x), "crown top", holes=[inner])
    for a, b in zip(inner, inner[1:] + inner[:1]):
        wall = [(*a, deck_height(a[0])), (*b, deck_height(b[0])), (*b, crown_plane(b[0])), (*a, crown_plane(a[0]))]
        round_part = min(math.hypot(*a), math.hypot(*b)) > CROWN_RADIUS - PARAPET - 0.01
        shell.face(
            wall,
            "panel",
            None,
            [(-p[0], -p[1], 0) for p in (a, b, b, a)] if round_part else None,  # smooth, towards the axis
            [0.78, 0.78, 1, 1],
            facing=(-a[0], -a[1], 0) if math.hypot(*b) > 11 else (1, math.copysign(1, a[1] + b[1]), 0),
        )

    def shade(p):
        wall = min(np.linalg.norm(np.array(p[:2]) - q) for q in inner)
        cab = math.hypot(p[0] - CAB_OFFSET, p[1]) - DRUM_RADIUS
        return 0.78 + 0.22 * min(max(min(wall, cab) / 1.5, 0), 1)

    grid = [(x, y) for x in np.arange(-11.5, 12, 1.0) for y in np.arange(-11.5, 12, 1.0)]
    loose = [p for p in grid if inside(p, inner) and min(math.dist(p, q) for q in inner) > 0.5]
    shell.flat(inner, deck_height, "deck", loose=loose, shade=shade)
    shell.flat(outline(SKIRT), lambda x, y: SKIRT, "dark", up=False, uv=lambda p: (0.5, strip_v("dark", 0.5)))


def build_shell():
    shell = Solid("shell")
    add_skin(shell)
    add_slots(shell)
    for side in (-1, 1):
        add_cheek(shell, side)
    add_ribbon(shell)
    add_crown(shell)
    return shell


def build_bridge():
    """The strip from the ribbon to the cab drum: panelled on top, with a kerb along both long sides."""
    near, half, edge = -(RIBBON_OUT[-1][1] - 0.30), BRIDGE_HALF_WIDTH, BRIDGE_HALF_WIDTH - KERB_WIDTH
    full_rise = CAB_OFFSET - DRUM_RADIUS + 0.30 - near
    reach = DRUM_RADIUS - 0.12  # the far end follows the drum, just inside it

    def far(y):
        return CAB_OFFSET - math.sqrt(reach**2 - y**2)

    def low(x, y=0.0):
        return deck_height(x) - 0.1

    def top(x, y=0.0):
        return crown_plane(x) + 0.03 + BRIDGE_RISE * (x - near) / full_rise

    def kerb(x, y=0.0):
        return top(x) + KERB_HEIGHT

    def wall(a, b, foot, head, facing, shades=(1, 1, 1, 1)):
        corners = [(*a, foot(a[0])), (*b, foot(b[0])), (*b, head(b[0])), (*a, head(a[0]))]
        bridge.face(corners, "deck", None, None, shades, facing)

    bridge, dim = Solid("bridge"), (0.78, 0.78, 1, 1)
    inner = [(far(y), y) for y in np.linspace(-edge, edge, 9)]
    bridge.flat([(near, -edge), *inner, (near, edge)], top, "crown top", uv=lambda p: (p[1] / BRIDGE_PANEL, (p[0] - near) / RING))
    bridge.flat(
        [(near, -half), (far(half), -half), *inner, (far(half), half), (near, half), (near, edge), (near, -edge)], low, "deck", up=False
    )
    wall((near, -edge), (near, edge), low, top, (-1, 0, 0), dim)
    for a, b in pairwise(inner):
        wall(a, b, low, top, (1, 0, 0), dim)
    for side in (-1, 1):
        ends = [((near, side * edge), (near, side * half), -1), ((far(edge), side * edge), (far(half), side * half), 1)]
        for a, b, way in ends:
            wall(a, b, low, top, (way, 0, 0), dim)
            wall(a, b, top, kerb, (way, 0, 0))
        (a, b, _), (c, d, _) = ends
        wall(a, c, top, kerb, (0, -side, 0))
        wall(b, d, low, top, (0, side, 0), dim)
        wall(b, d, top, kerb, (0, side, 0))
        bridge.face([(*p, kerb(p[0])) for p in (a, b, d, c)], "deck", facing=(0, 0, 1))
    return bridge


def build_plant(x, y, length, width, height):
    """A low equipment box: a plain foot, louvres along both long sides, and a lid that passes the walls."""
    walls = Solid("plant")
    # The walls end inside the lid, so the two never share a face.
    stops = [-0.1, PLANT_FOOT, height - PLANT_LID / 2]
    corners = [(x + a * length / 2, y + b * width / 2) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]

    def ring(above):
        return [(*p, deck_height(p[0]) + above) for p in corners]

    for (low, high), louvred in zip(pairwise(stops), (False, True)):
        foot, head = ring(low), ring(high)
        for i in range(4):
            j = (i + 1) % 4
            cell, long_side = [foot[i], foot[j], head[j], head[i]], i in (0, 2)
            if louvred and long_side:
                blades = (high - low) / PLANT_BLADE / LOUVRE_BLADES
                uvs = [(u, strip_v("louvre", part)) for u, part in ((0, 0.1), (0, 0.9), (blades, 0.9), (blades, 0.1))]
                walls.face(cell, "dark", uvs)
            else:
                walls.face(cell, "steel", None, None, 1.0 if louvred else [0.78, 0.78, 1, 1])
    walls.face(ring(stops[-1]), "steel")
    walls.face(ring(stops[0])[::-1], "steel")
    lid = box(
        "plant lid",
        (x, y),
        (length + 2 * PLANT_LIP, width + 2 * PLANT_LIP),
        0,
        lambda a: deck_height(a) + height - PLANT_LID,
        lambda a: deck_height(a) + height,
        "deck",
    )
    return [walls, lid]


def build_crown_top():
    """What stands on the crown: the strip to the cab, plant boxes and two posts."""
    made = [build_bridge()]
    for x, y, length, width, height in PLANT:
        for side in (-1, 1):
            made += build_plant(x, side * y, length, width, height)
    for x, y in POSTS:
        ring = [(x + POST_WIDTH / 2 * math.cos(a), y + POST_WIDTH / 2 * math.sin(a)) for a in np.arange(8) * math.pi / 4]
        made.append(prism("post", [(*p, deck_height(x) - 0.15) for p in ring], [(*p, POST_TOP) for p in ring], "deck"))
    return made


def box(name, centre, size, turn, bottom, top, material):
    """An upright box turned about its middle. bottom and top are heights, or functions of x."""
    c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
    corners = []
    for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        u, v = a * size[0] / 2, b * size[1] / 2
        corners.append((centre[0] + u * c - v * s, centre[1] + u * s + v * c))
    low = [(x, y, bottom(x) if callable(bottom) else bottom) for x, y in corners]
    high = [(x, y, top(x) if callable(top) else top) for x, y in corners]
    return prism(name, low, high, material)


# ================================================================ the cab
def cab_rim_plane(x):
    return CAB_RIM + CAB_SLOPE * (x - CAB_OFFSET)


def cab_point(radius, turn, z):
    """A point round the cab's axis. z is a height, or a function of x."""
    t = math.radians(turn)
    x, y = CAB_OFFSET + radius * math.cos(t), radius * math.sin(t)
    return np.array([x, y, z(x) if callable(z) else z])


GLASS_RADIUS = DRUM_RADIUS - 0.04  # to the corners between panes


def glass_corner(turn, height):
    """The edge between two panes, at a height. The pane leans 25 degrees; its edge leans a little more."""
    out = math.tan(math.radians(LEAN)) / math.cos(math.pi / PANES)
    return cab_point(GLASS_RADIUS + (height - SILL) * out, turn, height)


def build_cab():
    """Drum and glass: one closed shape whose top is hidden inside the roof slab."""
    cab = Solid("cab")
    step = 360 / PANES
    foot = lambda x: deck_height(x) - 0.15
    head = WINDOW_HEAD + 0.05
    for i in range(PANES):
        a = (i - 0.5) * step
        turns = (a, a + step / 2, a + step)
        low, high = [cab_point(DRUM_RADIUS, t, foot) for t in turns], [cab_point(DRUM_RADIUS, t, DRUM_ROUND) for t in turns]
        outward = [np.array([math.cos(math.radians(t)), math.sin(math.radians(t)), 0]) for t in turns]
        wall_uv = lambda k, p, i=i: (i + k / 2, (p[2] - SILL) / RING)
        for j in (0, 1):
            cell = [(j, low[j]), (j + 1, low[j + 1]), (j + 1, high[j + 1]), (j, high[j])]
            cab.face([p for _, p in cell], "panel", [wall_uv(*c) for c in cell], [outward[k] for k, _ in cell], [0.8, 0.8, 1, 1])
            cab.face([low[j + 1], low[j], cab_point(0, 0, foot)], "dark", [(0.5, strip_v("dark", 0.5))] * 3)
        # The round drum changes to the glass's corners, so that the two share their points. Any ledge between
        # them, however thin, draws a line right round the controller's view.
        sill = [glass_corner(turns[k], SILL) for k in (2, 0)]
        for cell in (
            [(0, high[0]), (1, high[1]), (0, sill[1])],
            [(1, high[1]), (2, sill[0]), (0, sill[1])],
            [(1, high[1]), (2, high[2]), (2, sill[0])],
        ):
            cab.face([p for _, p in cell], "panel", [wall_uv(*c) for c in cell], [outward[k] for k, _ in cell])
        top = [glass_corner(turns[k], head) for k in (0, 2)]
        uvs = [
            (0.02, strip_v("cab glass", 1)),
            (0.02, strip_v("cab glass", 0)),
            (0.98, strip_v("cab glass", 0)),
            (0.98, strip_v("cab glass", 1)),
        ]
        cab.face([sill[1], sill[0], top[1], top[0]], "glass", uvs)
        cab.face([top[0], top[1], cab_point(0, 0, head)], "dark", [(0.5, strip_v("dark", 0.5))] * 3)
    return cab


def build_roof():
    """The slab: fascia, rim, sunken deck and a dark ceiling, closed all round."""
    roof = Solid("roof")
    n = 84  # two to a fascia panel
    turns = [360 * i / n for i in range(n)]

    def fascia(turn, part):
        low = cab_point(FASCIA_FOOT_RADIUS, turn, WINDOW_HEAD)
        return low + part * (cab_point(CAB_RIM_RADIUS, turn, cab_rim_plane) - low)

    def around(radius, height):
        return lambda turn: cab_point(radius, turn, height)

    inner_radius = CAB_RIM_RADIUS - ROOF_PARAPET
    rim, lip = around(CAB_RIM_RADIUS, cab_rim_plane), around(inner_radius, cab_rim_plane)
    middle = around(inner_radius - 2.2, ROOF_DECK)

    def foot(turn):
        """The inner wall leans in with the fascia, so the level deck stays inside it."""
        top = lip(turn)
        low = cab_point(FASCIA_FOOT_RADIUS - ROOF_PARAPET, turn, WINDOW_HEAD)
        return top + (low - top) * (top[2] - ROOF_DECK) / (top[2] - low[2])

    def inward(turn):
        """The inner wall's smooth normal: towards the cab's axis, square to the wall's lean."""
        up = lip(turn) - foot(turn)
        axis = np.array([-math.cos(math.radians(turn)), -math.sin(math.radians(turn)), 0])
        return axis - (axis @ up) / (up @ up) * up

    drip = around(FASCIA_FOOT_RADIUS, WINDOW_HEAD)
    soffit = around(FASCIA_FOOT_RADIUS - 0.12, WINDOW_HEAD)
    for a, b in zip(turns, turns[1:] + [360.0]):
        cell = [(a, 0), (b, 0), (b, 1), (a, 1)]
        # The joints lean here too, as far for each metre as on the shell.
        uvs = [((t - LEAN_PER_METRE * (fascia(t, part)[2] - WINDOW_HEAD)) * FASCIA_PANELS / 360, part) for t, part in cell]
        roof.face([fascia(*p) for p in cell], "panel", uvs, [across(fascia, *p, 0.05, 0.01) for p in cell])
        roof.face([rim(a), rim(b), lip(b), lip(a)], "panel")
        roof.face([lip(a), lip(b), foot(b), foot(a)], "panel", None, [inward(a), inward(b), inward(b), inward(a)], [1, 1, 0.78, 0.78])
        roof.face([foot(a), foot(b), middle(b), middle(a)], "deck", None, None, [0.78, 0.78, 1, 1])
        roof.face([middle(a), middle(b), cab_point(0, 0, ROOF_DECK)], "deck")
        roof.face([drip(b), drip(a), soffit(a), soffit(b)], "panel", None, None, 0.75)
        roof.face([soffit(b), soffit(a), cab_point(0, 0, WINDOW_HEAD)], "dark", [(0.5, strip_v("dark", 0.5))] * 3)
    return roof


def build_rooftop():
    """Masts, whips, a box, cameras and domes, all standing on the sunken deck, and the two red lamps on the rim."""
    made = []

    def upright(name, bearing, out, size, foot, top, material="steel"):
        turn = AXIS - bearing
        x, y, _ = cab_point(out, turn, 0)
        made.append(box(name, (x, y), size, turn, foot, top, material))

    floor = ROOF_DECK - 0.1
    for bearing, out, top in MASTS:
        upright("mast", bearing, out, (MAST_WIDTH, MAST_WIDTH), floor, top, "dark")
        # The dark material reads the trim sheet, so every corner has to sit on its dark strip.
        spot = [(0.5, strip_v("dark", 0.5))] * 3
        made[-1].triangles = [(ids, material, spot, normals, shades) for ids, material, _, normals, shades in made[-1].triangles]
    for bearing, out, top in WHIPS:
        upright("whip", bearing, out, (WHIP_WIDTH, WHIP_WIDTH), floor, top)
    for name, size, places in (("roof box", BOX_SIZE, [ROOF_BOX]), ("camera", CAMERA_SIZE, CAMERAS)):
        for bearing, out, top in places:
            upright("pole", bearing, out, (POLE_WIDTH, POLE_WIDTH), floor, top - size[2] / 2)
            upright(name, bearing, out, size[:2], top - size[2], top)
    for bearing, out, top in DOMES:
        upright("pole", bearing, out, (POLE_WIDTH, POLE_WIDTH), floor, top - DOME_SIZE / 2)
        made.append(ball("dome", cab_point(out, AXIS - bearing, top - DOME_SIZE / 2), DOME_SIZE / 2, "steel"))
    for bearing in LAMP_BEARINGS:
        x, y, rim = cab_point(LAMP_OUT, AXIS - bearing, cab_rim_plane)
        upright("lamp stub", bearing, LAMP_OUT, (LAMP_STUB, LAMP_STUB), rim - 0.05, rim + LAMP_ABOVE_RIM)
        made.append(ball("lamp", (x, y, rim + LAMP_ABOVE_RIM), LAMP_SIZE / 2, "lamp"))
    return made


# ================================================================ the two blocks
def build_block(name, outline, roof, window=False):
    """Plain walls in level courses under a flat roof with a low parapet. window sinks the band into the -X wall."""
    solid = Solid(name)
    top, (left, right), (sill, head) = roof + BLOCK_PARAPET, BASE_WINDOW_Y, BASE_WINDOW_Z
    levels = [BLOCK_FOOT, *GROUND_ROWS, BLOCK_PLAIN, top]
    path, levels = list(outline), sorted({*levels, *((sill, head) if window else ())})
    if window:
        path += [(outline[0][0], y) for y in np.linspace(right, left, BASE_WINDOW_BAYS + 1)]

    def look(middle):
        x, y, z = middle
        if window and x < outline[0][0] + 0.01 and left < y < right and sill < z < head:
            uv = lambda p, side: (0.02 + 0.96 * (p[2] - sill) / (head - sill), strip_v("base glass", side))
            return BASE_WINDOW_DEPTH, "glass", uv, lambda p: 1.0
        return 0.0, "wall", lambda p, side: (0.5, max(p[2], BLOCK_PLAIN) / BLOCK_COURSE), lambda p: ground_shade(p[2])

    low, high = relief(solid, path, levels, look, {})
    close_block(solid, outline, low, high, roof)
    return solid


def close_block(solid, outline, low, high, roof):
    """The underside, parapet and roof of a plain block. low and high are its walls' lowest and highest outlines."""
    top = roof + BLOCK_PARAPET
    solid.flat(low, lambda x, y: BLOCK_FOOT, "wall", up=False)
    inner = inset(outline, BLOCK_PARAPET)
    solid.flat(high, lambda x, y: top, "deck", holes=[inner])
    for a, b in zip(inner, inner[1:] + inner[:1]):
        solid.face([(*a, roof), (*b, roof), (*b, top), (*a, top)], "deck", None, None, [0.78, 0.78, 1, 1], (a[1] - b[1], b[0] - a[0], 0))
    # The roof darkens softly where the shaft comes through it.
    foot = SHELL[0][1] / 2
    rings = [(r * math.cos(a), r * math.sin(a)) for r in (foot, foot + 1.5) for a in np.arange(24) * math.pi / 12]
    shade = lambda p: 0.78 + 0.22 * min(max((math.hypot(p[0], p[1]) - foot) / 1.5, 0), 1)
    solid.flat(inner, lambda x, y: roof, "deck", loose=rings if inside((0, 0), outline) else (), shade=shade)


def grid_columns(length):
    """A wall's columns from one end to the other, as (kind, start, end): piers, bays and fins."""

    def bay_width(bays):
        fins = (bays - 1) // FIN_EVERY  # none where it would touch the end pier
        return (length - 2 * PIER - fins * FIN) / bays

    bays = min(range(1, 100), key=lambda n: abs(bay_width(n) - BAY))
    kinds = [kind for k in range(bays) for kind in (("fin", "bay") if k and k % FIN_EVERY == 0 else ("bay",))]
    columns, start = [], 0.0
    for kind in ("pier", *kinds, "pier"):
        end = start + {"pier": PIER, "fin": FIN, "bay": bay_width(bays)}[kind]
        columns.append((kind, start, end))
        start = end
    return columns


def scatter_panes(bays):
    """Which kind each pane of a wall is, as rows of bays: the shares held to the nearest pane, and never three dark in a line."""
    wanted = np.array([share for *_, share in PANE_KINDS]) * bays * GRID_ROWS
    count = np.floor(wanted + 1e-9).astype(int)
    count[np.argsort(count - wanted, kind="stable")[: bays * GRID_ROWS - count.sum()]] += 1
    while True:
        kinds = pane_rng.permutation(np.repeat(np.arange(len(PANE_KINDS)), count)).reshape(GRID_ROWS, bays)
        dark = kinds == 0
        if not (dark[:, 2:] & dark[:, 1:-1] & dark[:, :-2]).any() and not (dark[2:] & dark[1:-1] & dark[:-2]).any():
            return kinds


def build_terminal_2():
    """The piece of Terminal 2 that the model removes: a flat curtain wall on every wall long enough for one."""
    solid, outline = Solid("terminal 2"), inset(TERMINAL_2, TERMINAL_2_GAP)
    rows, top = np.linspace(GRID_FOOT, GRID_HEAD, GRID_ROWS + 1).tolist(), TERMINAL_2_ROOF + BLOCK_PARAPET
    # Walls share their upright edges at a corner, so all of them have these points there.
    corner_levels = sorted({BLOCK_FOOT, *GROUND_ROWS, BLOCK_PLAIN, *rows, top})
    shade = lambda p: ground_shade(p[2])
    for a, b in zip(outline, outline[1:] + outline[:1]):
        a, b = np.array(a), np.array(b)
        length = float(np.linalg.norm(b - a))
        along = (b - a) / length
        out = (along[1], -along[0], 0)

        def quad(material, start, end, low, high, uv, a=a, along=along):
            corners = [np.array([*(a + along * s), z]) for s, z in ((start, low), (end, low), (end, high), (start, high))]
            solid.face(corners, material, [uv(p, side) for p, side in zip(corners, (0, 1, 1, 0))], None, [shade(p) for p in corners])

        def line_up(places, levels, a=a, along=along):
            return [np.array([*(a + along * s), z]) for s in places for z in levels]

        def course(p, side):
            return 0.5, max(p[2], BLOCK_PLAIN) / BLOCK_COURSE

        if length < GRID_LEAST:
            for low, high in pairwise(corner_levels):
                quad("wall", 0, length, low, high, course)
            continue
        for low, high in pairwise([z for z in corner_levels if z < GRID_FOOT]):
            quad("wall", 0, length, low, high, course)
        columns = grid_columns(length)
        ends = [0.0, *(end for *_, end in columns)]
        for far, near in ((GROUND_ROWS[2], GRID_FOOT), (top, GRID_HEAD)):  # skirt and fascia: plain, one long edge to many short
            solid.strip(line_up((0, length), [far]), line_up(ends, [near]), "wall", out, shade=shade)
        panes, bay = scatter_panes(sum(kind == "bay" for kind, *_ in columns)), 0
        for kind, start, end in columns:
            if kind == "pier":
                full = [z for z in corner_levels if GRID_FOOT <= z <= GRID_HEAD]
                left, right = (full, rows) if start == 0 else (rows, full)
                solid.strip(line_up([start], left), line_up([end], right), "deck", out, shade=shade)
                continue
            for row, (low, high) in enumerate(pairwise(rows)):
                if kind == "fin":
                    quad("deck", start, end, low, high, lambda p, side: (0.5, 0.5))
                else:
                    strip = f"pane {panes[row, bay]}"
                    quad("glass", start, end, low, high, lambda p, side, z=low, s=strip: (float(p[2] > z + 1), strip_v(s, side)))
            bay += kind == "bay"
    close_block(solid, outline, outline, outline, TERMINAL_2_ROOF)
    return solid


def build_blocks():
    yield build_block("base building", BASE_BUILDING, BASE_ROOF, window=True)
    yield build_terminal_2()


# ================================================================ textures and materials
def draw_wall():
    """One course of a plain wall, 1.2 m high, with a soft joint."""
    joint = line(128, 0, 1.0, 1.2)[:, None] * np.ones((1, 8))
    return blend(blank(8, 128, rgb(WALL)), rgb(WALL) * WALL_JOINT, joint)


def draw_panel():
    """One tile is one panel: a joint along each edge, nothing inside."""
    width, height = 128, 256
    joint = np.maximum(line(width, 0, 1.2, 1.2)[None, :], line(height, 0, 1.0, 1.2)[:, None])
    colour = blend(blank(width, height, rgb("#B4B9BE")), rgb(DARK), joint)
    groove = np.maximum(line(width, 0, 1.5, 2.5)[None, :], line(height, 0, 1.2, 2.5)[:, None])
    return colour, textures.normal_map(-0.006 * groove, 0.95, RING)


def draw_panes(colour, glow):
    """The seven panes of the Terminal 2 block, on the sheet's upper half: one look by day, seven lights at night."""
    up, across = TRIM_WIDTH / ((GRID_HEAD - GRID_FOOT) / GRID_ROWS), PANE_TILE / BAY  # pixels to a metre
    sides = np.maximum(line(PANE_TILE, 0, PANE_SIDE * across - 0.5, 1), line(PANE_TILE, PANE_TILE / 2, PANE_UPRIGHT / 2 * across - 0.5, 1))
    bars = np.maximum(line(TRIM_WIDTH, 0, PANE_END * up - 0.5, 1)[None, :], sides[:, None])
    height = ((np.arange(TRIM_WIDTH) + 0.5) / TRIM_WIDTH)[:, None]
    glass = rgb(PANE_FOOT_COLOUR) * (1 - height) + rgb(PANE_HEAD_COLOUR) * height
    face = blend(np.tile(glass, (PANE_TILE, 1, 1)), rgb(PANE_BAR), bars)
    pad = ((PANE_GUTTER // 2, PANE_GUTTER // 2), (0, 0), (0, 0))
    for kind, (light, level, _) in enumerate(PANE_KINDS):
        low, high = STRIPS[f"pane {kind}"]
        rows = slice(low - PANE_GUTTER // 2, high + PANE_GUTTER // 2)
        colour[rows] = np.pad(face, pad, mode="edge")
        glow[rows] = np.pad(level * (0.65 + 0.35 * height) * np.array(light) * (1 - bars[..., None]), pad, mode="edge")


def draw_trim():
    """The sheet of strips, as colour, relief and night glow."""
    colour, relief = blank(TRIM_WIDTH, TRIM_HEIGHT, rgb(DARK)), np.zeros((TRIM_HEIGHT, TRIM_WIDTH))
    glow = np.zeros((TRIM_HEIGHT, TRIM_WIDTH, 3))
    metre = TRIM_WIDTH / RING

    def rows(name, margin=5):
        low, high = STRIPS[name]
        return slice(max(low - margin, 0), min(high + margin, TRIM_HEIGHT))

    # Ribbon: two rows of glass to a tile, a bar down the middle. The bars stay dark at night.
    part = rows("ribbon")
    size = part.stop - part.start
    across_bar = np.maximum(line(TRIM_WIDTH, 0, 0.03 * metre, 1.5), line(TRIM_WIDTH, TRIM_WIDTH / 2, 0.03 * metre, 1.5))
    middle = np.clip((0.035 * 500 / RIBBON_ACROSS + 1.2 - np.abs(np.arange(size) + 0.5 - 250)) / 1.2, 0, 1)
    bars = np.maximum(across_bar[None, :], middle[:, None])
    colour[part] = blend(blank(TRIM_WIDTH, size, rgb("#6F9CA3")), rgb(DARK), bars)
    glow[part] = (1 - bars[..., None]) * to_linear(rgb("#9CCBFF")) * 0.45
    relief[part] = 0.02 * bars

    # Cheeks: ten boards to a ring, with a dark shadow line between them (J).
    grooves = np.max([line(TRIM_WIDTH, TRIM_WIDTH * i / 10, 2.0, 1.5) for i in range(10)], axis=0)
    colour[rows("ribs")] = blend(blank(TRIM_WIDTH, 1, rgb("#5A626B")), rgb(DARK), grooves[None, :])
    relief[rows("ribs")] = -0.012 * grooves
    colour[rows("sheet")] = rgb("#5A626B")

    # Louvres: each blade leans out towards its foot.
    phase = (np.arange(TRIM_WIDTH) + 0.5) * LOUVRE_BLADES / TRIM_WIDTH % 1
    colour[rows("louvre")] = blend(blank(TRIM_WIDTH, 1, rgb(DARK)), rgb(BLADE), (phase < 0.6).astype(float)[None, :])
    relief[rows("louvre")] = 0.01 * np.where(phase < 0.6, 1 - phase / 0.6, 0)

    # Glass: darker at the sill than at the head. The cab's panes meet in a thin dark line.
    ramp = np.linspace(0, 1, TRIM_WIDTH)[:, None]
    ramp = rgb(GLASS_SILL) * (1 - ramp) + rgb(GLASS_HEAD) * ramp
    for name in ("cab glass", "slot glass", "base glass"):
        colour[rows(name)] = ramp
    low, high = STRIPS["cab glass"]
    colour[low - 5 : low + 1] = colour[high - 1 : high + 5] = rgb("#14191C")
    # At night the cab's joints stay black, 0.05 m wide, or the band reads as one painted ring.
    part = np.linspace(0, 1, TRIM_WIDTH)[:, None]
    glow[low + 2 : high - 2] = np.array(CAB_GLOW[0]) * (1 - part) + np.array(CAB_GLOW[1]) * part
    glow[rows("slot glass")] = SLOT_GLOW
    low, high = STRIPS["base glass"]
    colour[low - 5 : low + 2] = colour[high - 2 : high + 5] = rgb(DARK)  # half an upright on each side of a bay
    glow[low + 2 : high - 2] = BASE_GLOW
    draw_panes(colour, glow)
    bump = blank(TRIM_WIDTH, TRIM_HEIGHT, (0.5, 0.5, 1.0))  # the panes' material has no normal map: their half stays flat
    bump[:TRIM_LOWER] = textures.normal_map(relief[:TRIM_LOWER], RING, RING * 2)
    return colour, bump, to_srgb(glow)


def make_materials():
    panel, panel_bump = draw_panel()
    trim, trim_bump, glow = draw_trim()
    panel, panel_bump = textures.image("panel_colour", panel), textures.image("panel_normal", panel_bump, data=True)
    trim, trim_bump = textures.image("trim_colour", trim), textures.image("trim_normal", trim_bump, data=True)
    glow = textures.image("trim_glow", glow)
    make = textures.material
    return {
        "panel": make("shell_panel", roughness=SHELL_ROUGHNESS, base=panel, normal=panel_bump, reflection=SHELL_REFLECTION),
        # The same panels where they face the sky: the rim's top and the strip to the cab.
        "crown top": make("crown_top", roughness=MATT, base=panel, normal=panel_bump),
        "cheek": make("notch_cheek", roughness=0.55, base=trim, normal=trim_bump),
        "ribbon": make("ribbon_glass", roughness=0.30, base=trim, normal=trim_bump, glow_image=glow, reflection=2.0),
        "glass": make("clear_glass", roughness=0.10, base=trim, glow_image=glow, reflection=2.0),
        "dark": make("dark_gap", roughness=0.90, base=trim, normal=trim_bump),
        "wall": make("grey_wall", roughness=0.55, base=textures.image("wall_colour", draw_wall())),
        "deck": make("white_deck", "#D9DAD8", roughness=MATT),
        "steel": make("painted_steel", "#7F858A", roughness=0.50),
        # The app finds the red lamps by this name.
        "lamp": make("obstruction_light", "#5A1512", roughness=0.50, glow=(1.0, 0.05, 0.02)),
    }


def build():
    solids = [build_shell(), *build_crown_top(), build_cab(), build_roof(), *build_rooftop(), *build_blocks()]
    for solid in solids:
        print("PART", solid.name, len(solid.triangles), "triangles")
    return to_object("ksfo_tower", solids, make_materials())


# ================================================================ measuring
def edge_between(test, low, high):
    """Where a test that holds at low stops holding, on the way to high."""
    for _ in range(40):
        middle = (low + high) / 2
        low, high = (middle, high) if test(middle) else (low, middle)
    return (low + high) / 2


def measure_tower(path, out):
    model, report = glb.Glb(path), measure.Report()
    measure.standard(report, model, triangles=24000, megabytes=2.0, materials=10)
    probe = measure.Probe(model)
    corners, names = model.corners.reshape(-1, 3), np.array([model.materials[m]["name"] for m in np.repeat(model.material, 3)])
    x, y, z = corners.T
    from_axis, from_cab = np.hypot(x, y), np.hypot(x - CAB_OFFSET, y)

    report.near("lowest point of the shell, m", z[names == "shell_panel"].min(), SKIRT, 0.01)
    report.near("lowest point of the blocks, m", z.min(), BLOCK_FOOT, 0.01)
    low = corners[(names == "shell_panel") & (z < SKIRT + 0.01) & (from_axis > 5.4)]
    _, centre, _ = measure.plane_and_circle(low)
    report.near("origin: shell axis x at the foot, m", centre[0], 0, 0.02)
    report.near("origin: shell axis y at the foot, m", centre[1], 0, 0.02)

    def outward(bearing, height):
        t = math.radians(AXIS - bearing)
        way = np.array([math.cos(t), math.sin(t), 0])
        # Below its roof the base building stands in the way: start inside it, where its walls are not seen.
        point, name, _ = probe.hit(way * (40 if height > BASE_ROOF + BLOCK_PARAPET else 8) + [0, 0, height], -way)
        return math.hypot(point[0], point[1]), name

    for height, target in ((3, 10.9), (14.4, 10.9), (20, 10.4), (26, 10.0), (30, 10.2), (35, 11.0), (40, 12.4), (45, 14.35), (50, 17.0), (55, 20.05)):
        report.size(f"shell diameter at {height} m", outward(28, height)[0] + outward(208, height)[0], target)
    plane, _, radius = measure.plane_and_circle(corners[(from_axis > 11.95) & (z > 58) & (z < 62)])
    report.size("crown rim diameter, m", 2 * radius, 24.1)
    report.size("crown rim height at bearing 118, m", plane[0] + plane[1] * 12.05, 61.2)
    report.size("crown rim height at bearing 298, m", plane[0] - plane[1] * 12.05, 59.4)
    report.near("crown tilt, degrees", math.degrees(math.atan(plane[1])), 4.5, 0.3)

    plane, centre, radius = measure.plane_and_circle(corners[(names == "shell_panel") & (from_cab > 7.65) & (z > 65.5)])
    report.size("cab roof rim diameter, m", 2 * radius, 15.4)
    report.near("cab offset towards 118, m", centre[0], 5.6, 0.10)
    report.near("cab offset sideways, m", centre[1], 0, 0.10)
    high, low = (plane[0] + plane[1] * (centre[0] + s * radius) for s in (1, -1))
    report.size("cab roof rim height at bearing 118, m", high, 67.5)
    report.size("cab roof rim height at bearing 298, m", low, 66.3)
    report.near("cab roof tilt, degrees", math.degrees(math.atan(plane[1])), 4.5, 0.3)

    glass = (names == "clear_glass") & (z > 60)
    report.near("glass sill height, m", z[glass].min(), 62.3, 0.001)
    drum = [
        np.linalg.norm(probe.hit((CAB_OFFSET + 6.2 * c, 6.2 * s, 61.6), (-c, -s, 0))[0][:2] - [CAB_OFFSET, 0]) for c, s in ((0, 1), (0, -1))
    ]
    report.size("drum diameter, m", sum(drum), 10.8)
    pane = model.corners[(model.material == model.material_named("clear_glass")) & (model.corners[:, :, 2].min(1) > 60)]
    normal = np.cross(pane[:, 1] - pane[:, 0], pane[:, 2] - pane[:, 0])
    normal /= np.linalg.norm(normal, axis=1, keepdims=True)
    lean = np.degrees(np.arcsin(-normal[:, 2]))
    report.near("glass lean, least, degrees", lean.min(), 25, 0.2)
    report.near("glass lean, most, degrees", lean.max(), 25, 0.2)
    report.near("glass panes", len(np.unique(np.round(normal, 3), axis=0)), 24, 0)
    report.near("roof deck height, m", probe.hit((CAB_OFFSET, 1, 90), (0, 0, -1))[0][2], 65.8, 0.10)
    foot = corners[(names == "shell_panel") & (from_cab > 6.62) & (from_cab < 7.0) & (z > 63.5) & (z < 65.0)]
    plane, _, foot_radius = measure.plane_and_circle(foot)
    report.near("fascia runs in by, m", radius - foot_radius, 1.1, 0.10)
    report.near("window head height, m", foot[:, 2].mean(), 64.8, 0.10)
    report.near("window head tilt, degrees", math.degrees(math.atan(plane[1])), 0, 0.5)
    report.near("glass height along the pane, m", (foot[:, 2].mean() - z[glass].min()) / math.cos(math.radians(25)), 2.7, 0.10)
    posts = corners[(names == "white_deck") & (np.abs(np.abs(y) - 7.4) < 0.2) & (np.abs(x + 4.5) < 0.2)]
    report.near("crown post above the rim beside it, m", posts[:, 2].max() - crown_plane(-4.5), 1.8, 0.10)

    # The notch: how wide it opens, and how far the ribbon stands behind the shell's edge.
    for height, opening, distance, width in (
        (20.0, 24.0, 4.20, 2.80),
        (30.0, 24.4, 4.20, 2.90),
        (35.0, 26.6, 4.24, 3.15),
        (40.0, 30.0, 4.34, 3.50),
        (45.0, 33.0, 4.52, 4.10),
        (50.0, 34.5, 4.78, 5.00),
        (55.0, 35.7, 5.20, 6.05),
        (59.0, 36.7, 5.62, 6.90),
    ):
        edges = [edge_between(lambda b, h=height: outward(b, h)[1] == "shell_panel", 298 + s * 44, 298) for s in (-1, 1)]
        ribbon = -probe.hit((-30, 0.3, height), (1, 0, 0))[0][0]
        sides = [
            edge_between(lambda y, h=height: (probe.hit((-30, y, h), (1, 0, 0)) or " ")[1:2] == ("ribbon_glass",), 0.3 * s, 6 * s)
            for s in (-1, 1)
        ]
        report.near(f"notch opening at {height} m, degrees", edges[1] - edges[0], 2 * opening, 1.0)
        report.size(f"ribbon distance from the axis at {height} m", ribbon, distance)
        report.size(f"ribbon width at {height} m", sides[1] - sides[0], width)
        edge_radius = outward(edges[0] - 0.2, height)[0]
        report.at_least(
            f"ribbon set back behind the shell's edge at {height} m", edge_radius * math.cos(math.radians(298 - edges[0])) - ribbon, 0.35
        )

    measure_joints(report, model, outward)
    measure_rooftop(report, model, probe)
    measure_crown_top(report, model)
    measure_colours(report, model)
    measure_eye(report, probe)
    measure_sill(report, model)
    measure_blocks(report, model, probe)
    measure_grid(report, model, probe)
    measure_matt(report, model, probe, outward)
    for name, factor in (("clear_glass", 2), ("ribbon_glass", 2), ("shell_panel", SHELL_REFLECTION), ("crown_top", 1)):
        shine = model.materials[model.material_named(name)].get("extensions", {}).get("KHR_materials_specular", {})
        found = shine.get("specularFactor", 1) * min(shine.get("specularColorFactor", [1, 1, 1]))
        report.near(f"{name} reflection strength", found, factor, 0.01)
    report.near("obstruction_light materials", sum(m["name"] == "obstruction_light" for m in model.materials), 1, 0)
    report.write(out)
    return report


def measure_joints(report, model, outward):
    """Panel joints and slots, from the texture coordinates and depths in the file."""
    skin_faces = (model.material == model.material_named("shell_panel")) & (np.hypot(*model.corners.mean(1)[:, :2].T) > 4.5)
    middle = model.corners.mean(1)
    for height in (30.0, 50.0):
        rows = np.where(skin_faces & (np.abs(middle[:, 2] - height) < 0.8) & (np.hypot(middle[:, 0], middle[:, 1]) > 4.9))[0]
        climbs, widths = [], []
        for t in rows:
            p, uv = model.corners[t], model.uvs[t]
            turn = np.unwrap(np.arctan2(p[:, 1], p[:, 0]))
            a = np.column_stack([turn - turn[0], p[:, 2] - p[0, 2]])[1:]
            by_turn, by_height = np.linalg.solve(a, uv[1:, 0] - uv[0, 0])
            climbs.append(math.degrees(-by_height / by_turn))
            widths.append(2 * math.pi * by_turn)
        report.near(f"upright joints round a circle at {height} m", float(np.median(widths)), 60, 0.5)
        report.near(f"joint lean at {height} m, degrees a metre towards decreasing bearing", float(np.median(climbs)), 2.41, 0.05)
    dark = np.where((model.material == model.material_named("dark_gap")) & (middle[:, 2] > 20) & (middle[:, 2] < 58))[0]
    outside = [
        t
        for t in dark
        if math.hypot(*middle[t][:2]) > 4.9 and middle[t][0] > -9 and abs(math.degrees(math.atan2(middle[t][1], middle[t][0]))) < 142
    ]
    z = model.corners[outside][:, :, 2]
    upper = z.min(1) > 45
    report.near("slot tops, m", z[upper].max(), 56.95, 0.10)
    report.near("slot bottoms, m", z[upper].min(), 49.5, 0.10)
    report.near("long slot top, m", z[~upper].max(), 42.0, 0.10)
    report.near("long slot bottom, m", z[~upper].min(), 24.6, 0.10)
    turns = np.arange(-23, 260, 0.25)  # from one side of the notch round to the other
    dark_at = [outward(b, SLOT_TOP - 0.3)[1] == "dark_gap" for b in turns]
    starts = [i for i in range(1, len(turns)) if dark_at[i] and not dark_at[i - 1]]
    stops = [i for i in range(1, len(turns)) if dark_at[i - 1] and not dark_at[i]]
    found = [float((turns[a] + turns[b]) / 2) % 360 for a, b in zip(starts, stops)]
    report.near("upper slots", len(found), 9, 0)
    # From just past the slot at 204, which leans as the joints do, to the notch.
    plain = [outward(b, h)[1] for h in np.arange(49.7, 57, 0.4) for b in np.arange(210 + LEAN_PER_METRE * (SLOT_TOP - h), 260, 0.5)]
    report.at_most(
        "dark spots on the skin from the slot at 204 round to the notch (none at 234)", sum(n != "shell_panel" for n in plain), 0
    )
    for bearing, seen in zip(sorted(SLOTS, key=lambda b: (b + 40) % 360), found):
        report.near(f"slot near bearing {bearing}", seen - 360 if seen - bearing > 180 else seen, bearing, 5)


def measure_rooftop(report, model, probe):
    """Every shape on the cab roof, found in the file and held against the brief's table."""
    found = []
    for part in measure.shells(model):
        p = model.corners[part["triangles"]].reshape(-1, 3)
        if p[:, 2].min() < 65.5 or len(part["triangles"]) > 500:
            continue
        low, high = p.min(0), p.max(0)
        x, y, _ = (low + high) / 2
        turn = math.atan2(y, x - CAB_OFFSET)
        across_it = p[:, :2] @ [-math.sin(turn), math.cos(turn)]
        found.append(
            {
                "name": model.materials[model.material[part["triangles"][0]]]["name"],
                "bearing": (AXIS - math.degrees(turn)) % 360,
                "out": math.hypot(x - CAB_OFFSET, y),
                "place": np.array([x, y]),
                "foot": low[2],
                "top": high[2],
                "width": np.ptp(across_it),
            }
        )
    report.near("shapes on the cab roof (8 masts, 4 whips, 5 fittings on poles, 2 lamps on stubs)", len(found), 26, 0)
    masts = [f for f in found if f["name"] == "dark_gap"]
    whips = [f for f in found if f["name"] == "painted_steel" and f["width"] < 0.055]
    heads = [f for f in found if f["name"] == "painted_steel" and f["foot"] > 67]
    poles = [f for f in found if f["name"] == "painted_steel" and 0.055 < f["width"] < 0.065]
    lamps = [f for f in found if f["name"] == "obstruction_light"]
    fittings = [ROOF_BOX, *CAMERAS, *DOMES]
    for kind, group, table, wide in (
        ("tall masts", masts, MASTS, MAST_WIDTH),
        ("thin whips", whips, WHIPS, WHIP_WIDTH),
        ("fittings on poles", heads, fittings, None),
    ):
        report.near(kind, len(group), len(table), 0)
        away, height = [], []
        for bearing, out, top in table:
            place = cab_point(out, AXIS - bearing, 0)[:2]
            nearest = min(group, key=lambda f: np.linalg.norm(f["place"] - place))
            away.append(np.linalg.norm(nearest["place"] - place))
            height.append(abs(nearest["top"] - top))
        report.at_most(f"{kind}: farthest from its place in the brief, m", max(away), 0.05)
        report.at_most(f"{kind}: largest error in the height of a top, m", max(height), 0.02)
        if wide:
            report.near(f"{kind}: widest, m", max(f["width"] for f in group), wide, 0.005)
    report.near("tall masts: lowest top, m", min(f["top"] for f in masts), 71.1, 0.02)
    report.near("highest point of the model, m", model.corners[:, :, 2].max(), 71.1, 0.02)
    gaps = []
    for f in masts + whips + poles:
        way = np.array([*(f["place"] - [CAB_OFFSET, 0]) / f["out"], 0])
        start = np.array([*f["place"], ROOF_DECK + 0.02]) + way * 0.09
        gaps.append(float(np.linalg.norm(probe.hit(start, way)[0] - start)))
    report.at_least("masts and poles: smallest gap to the parapet's inside, m", min(gaps), 0.02)
    report.near("red lamps", len(lamps), 2, 0)
    for f, bearing in zip(sorted(lamps, key=lambda f: f["bearing"]), sorted(LAMP_BEARINGS)):
        report.near(f"red lamp near {bearing}: bearing from the cab's axis", f["bearing"], bearing, 0.5)
        report.near(f"red lamp near {bearing}: distance from the cab's axis, m", f["out"], LAMP_OUT, 0.02)
        centre, rim = (f["foot"] + f["top"]) / 2, cab_rim_plane(f["place"][0])
        report.near(f"red lamp near {bearing}: centre above the rim, m", centre - rim, LAMP_ABOVE_RIM, 0.02)
        report.near(f"red lamp near {bearing}: size, m", f["top"] - f["foot"], LAMP_SIZE, 0.02)


def measure_crown_top(report, model):
    """The strip and the plant boxes, and whether the round parapets are shaded smooth inside."""
    p, normals = model.corners, model.normals
    panel = model.material == model.material_named("shell_panel")
    for name, middle, radius, low, high in (
        ("crown parapet", 0.0, CROWN_RADIUS - PARAPET, 57, 62),
        ("cab roof parapet", CAB_OFFSET, None, 65.7, 68),
    ):
        plan = p - [middle, 0, 0]
        out = np.hypot(plan[:, :, 0], plan[:, :, 1])
        unit = plan[:, :, :2] / out[:, :, None]
        inward = np.einsum("ijk,ijk->ij", normals[:, :, :2], -unit)
        face = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
        faces_in = np.einsum("ij,ij->i", face[:, :2], plan.mean(1)[:, :2]) < -0.5 * np.linalg.norm(face, axis=1) * out.mean(1)
        z = p[:, :, 2]
        chosen = panel & faces_in & (z.min(1) > low) & (z.max(1) < high)
        chosen &= (np.abs(out - radius).max(1) < 0.02) if radius else (out.min(1) > 6.3)
        flat = np.hypot(normals[:, :, 0], normals[:, :, 1])
        off = np.degrees(np.arccos(np.clip(inward[chosen] / flat[chosen], -1, 1)))
        report.at_least(f"{name}: faces round the inside", int(chosen.sum()), 160)
        report.at_most(f"{name}: normals turned from the axis by, degrees", off.max(), 0.5)

    spots = [  # name, what it should be, a point on the ground plan
        ("strip top, middle", "crown_top", (-3.0, 0.4), 0.03 + BRIDGE_RISE * 2.45 / 5.95),
        ("strip kerb, one side", "white_deck", (-3.0, 3.43), 0.03 + BRIDGE_RISE * 2.45 / 5.95 + KERB_HEIGHT),
        ("strip kerb, other side", "white_deck", (-3.0, -3.43), 0.03 + BRIDGE_RISE * 2.45 / 5.95 + KERB_HEIGHT),
    ]
    probe = measure.Probe(model)
    for name, material, (x, y), above in spots:
        point, seen, _ = probe.hit((x, y, 64), (0, 0, -1))
        report.near(f"{name}: height above the rim plane, m", point[2] - crown_plane(x), above, 0.01)
        report.near(f"{name}: is {material}", int(seen == material), 1, 0)
    gap = []
    for y in (-3.4, -3.0, 0.0, 3.0, 3.4):  # looking along the strip, it must run into the drum
        drum = probe.hit((-4, y, 62), (1, 0, 0))[0][0]
        gap.append(probe.hit((drum - 0.02, y, 64), (0, 0, -1))[0][2] - crown_plane(drum - 0.02))
    report.at_least("strip where it meets the drum: lowest height above the rim plane, m", min(gap), 0.70)
    top = probe.hit((-3.0, 0.4, 64), (0, 0, -1))[2]
    along = np.column_stack([p[top][1:, 0] - p[top][0, 0], p[top][1:, 1] - p[top][0, 1]])
    by = np.linalg.solve(along, model.uvs[top][1:] - model.uvs[top][0])
    report.near("strip panel width, m", 1 / np.linalg.norm(by[:, 0]), BRIDGE_PANEL, 0.01)
    report.near("strip panel length, m", 1 / np.linalg.norm(by[:, 1]), RING, 0.01)
    for x, y, length, width, height in PLANT:
        for side in (-1, 1):
            name = f"plant box at {x}, {side * y}"
            point, seen, _ = probe.hit((x, side * y, 64), (0, 0, -1))
            report.near(f"{name}: height, m", point[2] - deck_height(x), height, 0.02)
            report.near(f"{name}: white lid", int(seen == "white_deck"), 1, 0)
            marks = []
            for face in (-1, 1):
                start = np.array([x, side * y + face * (width / 2 + 0.3), 0])
                at = [probe.hit(start + [0, 0, deck_height(x) + h], (0, -face, 0)) for h in (0.06, 0.3, height - 0.03)]
                marks += [at[0][1] == "painted_steel", at[1][1] == "dark_gap", at[2][1] == "white_deck"]
                marks.append(abs(abs(at[1][0][1] - at[2][0][1]) - PLANT_LIP) < 0.005)
                t = at[1][2]
                climb = [abs(b[2] - a[2]) for a, b in ((p[t][0], p[t][1]), (p[t][1], p[t][2]), (p[t][2], p[t][0]))]
                turn = [abs(b[0] - a[0]) for a, b in ((model.uvs[t][i], model.uvs[t][(i + 1) % 3]) for i in range(3))]
                marks.append(abs(max(climb) / (max(turn) * LOUVRE_BLADES) - PLANT_BLADE) < 0.06)
            report.near(f"{name}: plain foot, louvres and lid edge on both long sides", sum(marks), len(marks), 0)


def measure_colours(report, model):
    """Colours and night glow, read from the pictures inside the file."""

    def spot(material, slot, strip, along, part=0.5):
        holder = model.materials[model.material_named(material)]
        texture = holder["emissiveTexture"] if slot == "glow" else holder["pbrMetallicRoughness"]["baseColorTexture"]
        picture = model.picture(model.json["textures"][texture["index"]]["source"])
        row, column = int(strip_v(strip, part) * picture.shape[0]), int(along * picture.shape[1])
        return picture[row, min(column, picture.shape[1] - 1)]

    def compare(name, found, wanted):
        shown = "#" + "".join(f"{round(float(c) * 255):02X}" for c in found)
        report.near(f"{name}: {shown}, wanted {wanted}, largest step off", float(np.abs(found - rgb(wanted)).max() * 255), 0, 1.5)

    for strip in ("cab glass", "slot glass"):
        compare(f"{strip} at the sill", spot("clear_glass", "base", strip, 0.0), GLASS_SILL)
        compare(f"{strip} at the head", spot("clear_glass", "base", strip, 1.0), GLASS_HEAD)
    compare("louvre blade", spot("dark_gap", "base", "louvre", 0.3 / LOUVRE_BLADES), BLADE)
    compare("louvre gap", spot("dark_gap", "base", "louvre", 0.8 / LOUVRE_BLADES), DARK)
    compare("tall mast", spot("dark_gap", "base", "dark", 0.5), DARK)
    compare("cab glass at night, sill", spot("clear_glass", "glow", "cab glass", 0.0), "#3B3937")
    compare("cab glass at night, head", spot("clear_glass", "glow", "cab glass", 1.0), "#302F2D")
    for side in (0.004, 0.996):
        report.near("cab glass at night, joint", float(spot("clear_glass", "glow", "cab glass", 0.5, side).max()), 0, 0.001)
    compare("base building window at night", spot("clear_glass", "glow", "base glass", 0.5), "#958979")
    report.near("base building window at night, upright", float(spot("clear_glass", "glow", "base glass", 0.5, 0.01).max()), 0, 0.001)
    course = model.materials[model.material_named("grey_wall")]["pbrMetallicRoughness"]["baseColorTexture"]["index"]
    course = model.picture(model.json["textures"][course]["source"])
    compare("block wall", course[64, 4], WALL)
    report.near("block wall, joint against wall", float(course[0, 4, 1] / course[64, 4, 1]), WALL_JOINT, 0.01)
    white = model.materials[model.material_named("white_deck")]["pbrMetallicRoughness"]["baseColorFactor"][:3]
    compare("crown posts, decks and block roofs", to_srgb(white), "#D9DAD8")
    for along, wanted in ((0.03, PANE_FOOT_COLOUR), (0.97, PANE_HEAD_COLOUR)):
        compare(f"terminal 2 pane, {along} of the way up", spot("clear_glass", "base", "pane 3", along, 0.25), wanted)
    for name, along, part in (("side", 0.5, 0.005), ("foot", 0.01, 0.25), ("head", 0.99, 0.25), ("middle upright", 0.5, 0.5)):
        compare(f"terminal 2 pane, bar at the {name}", spot("clear_glass", "base", "pane 3", along, part), PANE_BAR)
        dark = max(float(spot("clear_glass", "glow", f"pane {kind}", along, part).max()) for kind in range(len(PANE_KINDS)))
        report.near(f"terminal 2 pane at night, bar at the {name}", dark, 0, 0.001)
    for kind, (light, level, _) in enumerate(PANE_KINDS):
        for along in (0.03, 0.97):
            glowing = to_srgb(level * (0.65 + 0.35 * along) * np.array(light))
            off = np.abs(spot("clear_glass", "glow", f"pane {kind}", along, 0.25) - glowing).max() * 255
            report.near(f"terminal 2 pane {kind} at night, {along} of the way up, largest step off", float(off), 0, 1.5)
    compare("slot windows at night", spot("clear_glass", "glow", "slot glass", 0.5), "#595245")
    paint = model.materials[model.material_named("shell_panel")]["pbrMetallicRoughness"]
    report.near("shell roughness", paint.get("roughnessFactor", 1), SHELL_ROUGHNESS, 0.001)
    report.near("shell metallic", paint.get("metallicFactor", 1), 0, 0)


def measure_eye(report, probe):
    """The full turn from the controller's eye: what stands between 25 below and 15 above the horizon."""
    lowest, blocked = {}, set()
    for bearing in range(0, 360, 5):
        t = math.radians(AXIS - bearing)
        for height in np.arange(-25, 40, 0.5):
            e = math.radians(height)
            seen = probe.hit((CAB_OFFSET, 0, EYE_HEIGHT), (math.cos(e) * math.cos(t), math.cos(e) * math.sin(t), math.sin(e)))
            if seen and seen[0][2] > 63.5 and bearing not in lowest:
                lowest[bearing] = float(height)
            if seen and seen[0][2] <= 63.5 and height > -25:
                blocked.add(seen[1])
    report.at_least("eye: lowest roof edge above the horizon, any side, degrees", min(lowest.values()), 15)
    report.note("eye: materials seen below the horizon (outside deck, rim and posts)", sorted(blocked))


def measure_sill(report, model):
    """Slivers slip between the rays, so every face round the glass is checked: none may face the controller."""
    p = model.corners
    middle, z = p.mean(1), p[:, :, 2]
    face = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    near = (np.hypot(middle[:, 0] - CAB_OFFSET, middle[:, 1]) < 7) & (z.max(1) > 61.0 + 1e-3) & (z.min(1) < 64.7)
    glass = model.material == model.material_named("clear_glass")
    parts = [part["triangles"] for part in measure.shells(model)]
    cab = next(t for t in parts if (glass[t] & (z[t].min(1) > 60)).any())
    # The crown's rim and the strip to the ribbon reach 61.2 m on the outside deck, which the controller may see.
    deck = np.zeros(len(p), bool)
    for t in parts:
        if t is not cab and z[t].max() < SILL:
            deck[t] = True
    for height in (62, 63, 64):
        shows = near & (np.einsum("ij,ij->i", face, [CAB_OFFSET, 0, height] - middle) > 0)
        report.at_most(f"eye at {height} m: faces between 61.0 and 64.7 m that show from inside", int((shows & ~deck).sum()), 0)
        report.note(f"eye at {height} m: faces of the outside deck in that range, allowed", int((shows & deck).sum()))
    # Drum and glass meet in 24 edges: each belongs to one face of either, and to nothing else.
    edges = {}
    for t in cab:
        for a, b in ((0, 1), (1, 2), (2, 0)):
            if abs(z[t, a] - SILL) < 1e-3 and abs(z[t, b] - SILL) < 1e-3:
                edges.setdefault(frozenset(tuple(np.round(p[t, i], 3)) for i in (a, b)), []).append(bool(glass[t]))
    shared = sum(sorted(sides) == [False, True] for sides in edges.values())
    report.near("sill edges shared by one face of the drum and one of the glass", shared, PANES, 0)
    report.near("sill edges in all", len(edges), PANES, 0)


def measure_blocks(report, model, probe):
    """The base building and the Terminal 2 block: heights, outlines, walls and the window band."""
    down = lambda x, y: probe.hit((x, y, 40), (0, 0, -1))
    for name, (x, y), height in (
        ("base building, roof", (-10, -20), BASE_ROOF),
        ("base building, parapet", (-18.15, 10), BASE_ROOF + BLOCK_PARAPET),
        ("terminal 2 block, roof", (-25, 130), TERMINAL_2_ROOF),
        ("terminal 2 block, parapet", (-43.31, 137.83), TERMINAL_2_ROOF + BLOCK_PARAPET),
    ):
        point, seen, _ = down(x, y)
        report.near(f"{name}: height, m", point[2], height, 0.01)
        report.near(f"{name}: white roof", int(seen == "white_deck"), 1, 0)
    walls = model.corners[model.material == model.material_named("grey_wall")].reshape(-1, 3)
    for name, outline, mine in (("base building", BASE_BUILDING, walls[:, 1] < 60), ("terminal 2 block", TERMINAL_2, walls[:, 1] > 60)):
        away = [np.hypot(*(walls[mine][:, :2] - corner).T).min() for corner in outline]
        report.at_most(f"{name}: farthest corner from the brief's, m", max(away), 0.01 if name[0] == "b" else 0.15)
    into = lambda y, height: probe.hit((-30, y, height), (1, 0, 0))
    report.near("window band: sunk by, m", into(-5, 12)[0][0] - into(-5, 8)[0][0], BASE_WINDOW_DEPTH, 0.01)
    ys, zs = np.arange(-14, 6, 0.02), np.arange(8, 14.7, 0.01)
    across, up = [y for y in ys if into(y, 12)[1] == "clear_glass"], [h for h in zs if into(-5, h)[1] == "clear_glass"]
    for name, found, target in (("least y", across[0], -12.0), ("most y", across[-1], 3.5), ("sill", up[0], 9.5), ("head", up[-1], 14.0)):
        report.near(f"window band: {name}, m", found, target, 0.03)
    t = into(-5, 5)[2]
    rise, turn = np.ptp(model.corners[t][:, 2]), np.ptp(model.uvs[t][:, 1])
    report.near("block walls: height of a course, m", rise / turn, BLOCK_COURSE, 0.01)


def measure_grid(report, model, probe):
    """The Terminal 2 block's curtain wall, counted in the file and then met by rays."""
    outline = inset(TERMINAL_2, TERMINAL_2_GAP)
    glass = (model.material == model.material_named("clear_glass")) & (model.corners[:, :, 1].min(1) > 60)
    kinds = np.floor(((1 - model.uvs[:, :, 1].mean(1)) * TRIM_HEIGHT - TRIM_LOWER) / (PANE_TILE + PANE_GUTTER)).astype(int)
    area = measure.areas(model)

    def on_wall(a, b):
        """The panes of one wall: its triangles, where each starts and ends along it, and the wall's direction outward."""
        a, b = np.array(a), np.array(b)
        length = float(np.linalg.norm(b - a))
        along = (b - a) / length
        out = np.array([along[1], -along[0]])
        plan = model.corners[:, :, :2] - a
        t = np.where(glass & (np.abs(plan @ out).max(1) < 0.001) & ((plan @ along).min(1) > 0) & ((plan @ along).max(1) < length))[0]
        return t, (plan[t] @ along).min(1), (plan[t] @ along).max(1), a, along, out, length

    walls = [(a, b) for a, b in zip(outline, outline[1:] + outline[:1]) if math.dist(a, b) >= GRID_LEAST]
    found = [on_wall(*wall) for wall in walls]
    report.near("terminal 2 grid: walls of 4 m or more that carry it", sum(len(f[0]) > 0 for f in found), len(walls), 0)
    report.near("terminal 2 grid: panes on no such wall", int(glass.sum()) - sum(len(f[0]) for f in found), 0, 0)
    report.note("terminal 2 grid: length and bays of each wall", [[round(float(f[6]), 2), len(np.unique(f[1].round(2)))] for f in found])

    t, start, end, a, along, out, length = on_wall(outline[9], outline[10])
    z = model.corners[t][:, :, 2]
    starts, ends, feet, heads = (np.unique(v.round(2)) for v in (start, end, z.min(1), z.max(1)))
    report.near("airfield front: length, m", length, 60.6, 0.1)
    report.near("airfield front: bays", len(starts), 36, 0)
    report.near("airfield front: rows", len(feet), 5, 0)
    report.near("airfield front: narrowest bay, m", (ends - starts).min(), BAY, 0.05)
    report.near("airfield front: widest bay, m", (ends - starts).max(), BAY, 0.05)
    report.near("airfield front: foot of the glass, m", feet[0], 0.5, 0.01)
    report.near("airfield front: head of the glass, m", heads[-1], 17.8, 0.01)
    report.near("airfield front: height of a row, m", (heads - feet).mean(), 3.46, 0.01)
    fins = [(p, q) for p, q in zip(ends, starts[1:]) if q - p > 0.05]
    report.near("airfield front: fins", len(fins), 5, 0)
    report.near("airfield front: narrowest fin, m", min(q - p for p, q in fins), FIN, 0.02)
    report.near("airfield front: piers, m", (starts[0] + length - ends[-1]) / 2, PIER, 0.01)

    def seen(s, height):
        point, name, _ = probe.hit([*(a + along * s + out * 20), height], [*-out, 0])
        depths.append(abs(float((point[:2] - a) @ out)))
        return name

    depths, middles = [], (feet + heads) / 2
    hits = sum(seen((p + q) / 2, height) == "clear_glass" for p, q in zip(starts, ends) for height in middles)
    report.near("airfield front: rays at the middle of every pane that find clear_glass", hits, 36 * 5, 0)
    for height in (0.3, 18.5):
        places = np.arange(0.25, length, 0.5)
        hits = sum(seen(s, height) == "grey_wall" for s in places)
        report.near(f"airfield front: rays at {height} m that find grey_wall", hits, len(places), 0)
    for name, places in (("piers", (PIER / 2, length - PIER / 2)), ("fins", [(p + q) / 2 for p, q in fins])):
        hits = sum(seen(s, height) == "white_deck" for s in places for height in middles)
        report.near(f"airfield front: rays at the {name} that find white_deck", hits, len(places) * len(middles), 0)
    report.at_most("airfield front: farthest any of these stands out or in, m", max(depths), 0.001)

    for name, chosen in (("terminal 2 grid", np.where(glass)[0]), ("airfield front", t)):
        shares = np.array([area[chosen][kinds[chosen] == k].sum() for k in range(len(PANE_KINDS))]) / area[chosen].sum()
        report.near(f"{name}: dark share of the glass, percent", 100 * shares[0], 15, 3)
        off = max(abs(share - wanted) for share, (*_, wanted) in zip(shares, PANE_KINDS))
        report.at_most(f"{name}: farthest any kind of pane is from its share, percent", 100 * off, 3)
    dark = np.zeros((len(feet), len(starts)), bool)
    for i, s, foot in zip(t, start.round(2), z.min(1).round(2)):
        dark[np.searchsorted(feet, foot), np.searchsorted(starts, s)] |= kinds[i] == 0
    longest = max(len(run) for row in dark for run in "".join("x" if d else " " for d in row).split(" "))
    report.at_most("airfield front: most dark panes side by side", longest, 2)


def measure_matt(report, model, probe, outward):
    """What faces the sky is matt, and what stands upright keeps its satin."""
    paint = lambda name: model.materials[model.material_named(name)]["pbrMetallicRoughness"]
    for name, wanted in (("crown_top", 0.85), ("white_deck", 0.85), ("shell_panel", 0.35)):
        report.near(f"{name}: roughness", paint(name).get("roughnessFactor", 1), wanted, 0.001)
        report.near(f"{name}: metallic", paint(name).get("metallicFactor", 1), 0, 0)
    pictures = [
        [model.json["textures"][texture["index"]]["source"] for texture in (paint(name)["baseColorTexture"], holder["normalTexture"])]
        for name, holder in ((name, model.materials[model.material_named(name)]) for name in ("crown_top", "shell_panel"))
    ]
    report.near("crown_top uses the shell panel's own images", int(pictures[0] == pictures[1]), 1, 0)

    turn = lambda bearing: math.radians(AXIS - bearing)
    middle = CROWN_RADIUS - PARAPET / 2
    places = {f"rim top at bearing {b}": (middle * math.cos(turn(b)), middle * math.sin(turn(b))) for b in (28, 118, 208)}
    for side, name in ((1, "one"), (-1, "other")):
        tip, corner = (cheek_point(side, part, CROWN_HEIGHT)[:2] for part in (0, 1))
        way = (corner - tip) / np.linalg.norm(corner - tip)
        places[f"rim top along the {name} cheek"] = (tip + corner) / 2 + side * PARAPET / 2 * np.array([-way[1], way[0]])
    places["strip to the cab"] = (-3.0, 0.4)
    for name, (x, y) in places.items():
        found = probe.hit((x, y, 64), (0, 0, -1))[1]
        report.near(f"{name}: {found}, wanted crown_top", int(found == "crown_top"), 1, 0)
    for bearing in (28, 118, 208):
        c, s = math.cos(turn(bearing)), math.sin(turn(bearing))
        inner = probe.hit((10 * c, 10 * s, deck_height(10 * c) + 0.7), (c, s, 0))[1]
        # Aimed 0.2 m beside the cab's axis: straight at it, the ray runs along the edge of two facets and can slip through.
        cab = lambda height, c=c, s=s: probe.hit((CAB_OFFSET + 9 * c - 0.2 * s, 9 * s + 0.2 * c, height), (-c, -s, 0))[1]
        for name, found in (("skin", outward(bearing, 50)[1]), ("drum", cab(62.0)), ("fascia", cab(65.6)), ("rim's inner wall", inner)):
            report.near(f"{name} at bearing {bearing}: {found}, wanted shell_panel", int(found == "shell_panel"), 1, 0)
    p = model.corners
    face = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    level = (face[:, 2] > 0.9 * np.linalg.norm(face, axis=1)) & (p[:, :, 2].max(1) < SILL)
    report.near("level faces of shell_panel below the cab", int((level & (model.material == model.material_named("shell_panel"))).sum()), 0, 0)


# ================================================================ stills
def photo(camera_at, yaw, pitch, roll, focal, size, crop=None, centre=None):
    """A camera solved from a photo: place, direction (degrees), focal length and size in pixels.

    centre is the pixel the lens points at, for a photo that was cropped or straightened.
    """
    shift = ((size[0] / 2 - centre[0]) / size[0], (centre[1] - size[1] / 2) / size[0]) if centre else (0, 0)
    view = 2 * math.degrees(math.atan(size[0] / 2 / focal))
    return {"eye": camera_at, "yaw": yaw, "pitch": pitch, "roll": roll, "view": view, "size": size, "crop": crop, "shift": shift}


NOON = {"turn": AXIS - 180, "elevation": 60}
MORNING = {"turn": AXIS - 95, "elevation": 35}
AFTERNOON = {"turn": AXIS - 215, "elevation": 50}
LOW_MORNING, LOW_EVENING = {"turn": AXIS - 104.7, "elevation": 18.2}, {"turn": AXIS - 245.3, "elevation": 28.5}
VIEWS = {
    "1_landside": {**photo([-196.87, 94.3, 20.03], -21.205, 4.458, -0.708, 5591, (4032, 3024), (0.44, 0.18, 0.76, 0.62)), "light": NOON},
    "2_landside_top": {**photo([-117.2, 108.0, 4.08], -32.922, 32.911, 2.229, 13997, (3042, 2282), centre=(-285, -2359)), "light": NOON},
    "3_airfield": {"at": (122, 500, 4), "target": (0, 0, 36.5), "view": 8.4, "size": (1100, 1100), "light": MORNING},
    "4_south": {**photo([43.75, -52.07, 24.37], 127.460, 17.779, -0.487, 2298, (1068, 1600), centre=(572, 897)), "light": AFTERNOON},
    "5_plan": {"eye": (0, 0, 300), "yaw": AXIS, "pitch": -90, "flat": 80, "size": (1200, 1200), "light": NOON},
    "6_night": {"same_as": "1_landside", "night": True},
    "8_across_field": {"at": (118, 3000, 20), "target": (0, 0, 40), "view": 4, "size": (1200, 900), "light": MORNING, "silhouette": True},
    "9_south_west": {**photo([-97.9, -121.6, 15.1], 51.52, 9.47, 1.34, 11777 / 2, (2000, 3000)), "light": AFTERNOON},
    "9_south_west_night": {"same_as": "9_south_west", "night": True},
    "15_close": {"at": (330, 45, 30), "target": (0, 0, 52), "view": 60, "size": (1400, 1050), "light": AFTERNOON},
    "10_cab_close": {"at": (300, 28, 68), "target": (1, 0, 63), "view": 55, "size": (1400, 1050), "light": NOON},
    "11_front": {"at": (118, 800, 36), "target": (0, 0, 36), "flat": 84, "size": (900, 900), "light": NOON},
    "12_side": {"at": (28, 800, 36), "target": (0, 0, 36), "flat": 84, "size": (900, 900), "light": NOON},
    "13_back": {"at": (298, 800, 36), "target": (0, 0, 36), "flat": 84, "size": (900, 900), "light": NOON},
    "14_night_cab": {"at": (150, 60, 66), "target": (4, 0, 64), "view": 40, "size": (1200, 900), "night": True},
}
# The same places as the app's stills 26 and 23, and the Terminal 2 block from the air.
VIEWS["17_foot"] = {"eye": (-40.4, 19.7, 24.0), "yaw": AXIS - 144, "pitch": -19.6, "view": 50, "size": (1400, 800), "light": AFTERNOON}
VIEWS["17_foot_night"] = {"same_as": "17_foot", "night": True}
VIEWS["18_airfield"] = {"eye": (300, 0, 45), "target": (0, 0, 36), "view": 24, "size": (1400, 800), "light": MORNING}
VIEWS["19_terminal_2"] = {"eye": (-140, 40, 75), "target": (-15, 80, 12), "view": 60, "size": (1400, 800), "light": NOON}
# The cab's own view as in the app's stills 02 and 06, with the sun of 23 September at 08:35 and 16:34. Blender's
# daylight is brighter than the app's, so these are taken 0.7 stops down.
VIEWS["20_cab_runways"] = {"eye": (CAB_OFFSET, 0, EYE_HEIGHT), "yaw": 0, "pitch": -4, "view": 60, "size": (1920, 1080), "light": LOW_MORNING, "exposure": -0.7}  # fmt: skip
VIEWS["20_cab_terminal"] = {"eye": (CAB_OFFSET, 0, EYE_HEIGHT), "yaw": AXIS - 265, "pitch": -4, "view": 60, "size": (1920, 1080), "light": LOW_EVENING, "exposure": -0.7}  # fmt: skip
# The Terminal 2 block's airfield front from bearing 72, which it faces: 45 m and 300 m away.
VIEWS["21_front_close"] = {"eye": (14.5, 171.0, 8), "target": (-16.8, 138.7, 9.5), "view": 70, "size": (1920, 1080), "light": LOW_MORNING, "exposure": -0.7}  # fmt: skip
VIEWS["21_front_close_night"] = {"same_as": "21_front_close", "night": True, "exposure": 0}
VIEWS["22_front_300"] = {"eye": (192.0, 354.1, 25), "target": (-16.8, 138.7, 12), "view": 24, "size": (1920, 1080), "light": LOW_MORNING, "exposure": -0.7}  # fmt: skip
VIEWS["22_front_300_night"] = {"same_as": "22_front_300", "night": True, "exposure": 0}
# From the controller's eye down to the plant boxes on the lobe the sun reaches.
VIEWS["16_plant"] = {"eye": (CAB_OFFSET, 0, EYE_HEIGHT), "yaw": 128, "pitch": -20, "view": 52, "size": (1500, 1000), "light": AFTERNOON}
for name in ("day", "night"):
    for i in range(6):
        VIEWS[f"7_from_cab_{name}_{118 + 60 * i if i < 5 else 58}"] = {
            "eye": (CAB_OFFSET, 0, EYE_HEIGHT), "yaw": -60 * i, "pitch": -2, "view": 62, "size": (960, 720), "light": NOON, "night": name == "night",
        }  # fmt: skip

# The walkway past the tower (OSM way/550704743, 5 to 20 m up), the only neighbour the app draws at its foot.
WALKWAY = [(19.1, 125.3), (20.2, 123.3), (31, 103.9), (28.7, 101.7), (30.7, 99.7), (32.4, 101.4), (39.5, 88.5), (24.4, 61.8), (17.6, 61.8), (17.9, 50.3), (16.2, 47.3), (16.4, 24.7), (12, 25.4), (13, -31.1), (27.9, -30.6), (21.2, -21.2), (21.4, 46.1), (24.1, 50.8), (30.4, 50.9), (30.3, 61.9), (45.6, 88.4), (23.7, 127.1)]  # fmt: skip


def render(path, out, wanted):
    views.clear_scene()
    views.load(path)
    views.ground()
    views.block("walkway", WALKWAY, 20, foot=5)
    views.settings()
    for name in VIEWS if "all" in wanted else [v for v in VIEWS if any(v.startswith(w) for w in wanted)]:
        view = dict(VIEWS[name])
        if "same_as" in view:
            view = {**VIEWS[view["same_as"]], **view}
        eye = views.at(*view["at"], AXIS) if "at" in view else view["eye"]
        sun = view.get("light", NOON)
        views.light(sun["turn"], sun["elevation"], view.get("night", False))
        bpy.context.scene.view_settings.exposure = view.get("exposure", 0)
        views.camera(
            eye,
            view.get("target"),
            view.get("view", 60),
            view.get("yaw"),
            view.get("pitch"),
            view.get("roll", 0),
            view.get("flat"),
            view.get("shift", (0, 0)),
        )
        views.silhouette(view.get("silhouette", False))
        scene, crop = bpy.context.scene, view.get("crop")
        scene.render.use_border = scene.render.use_crop_to_border = bool(crop)
        if crop:  # left, top, right, bottom, as parts of the picture
            scene.render.border_min_x, scene.render.border_max_x = crop[0], crop[2]
            scene.render.border_min_y, scene.render.border_max_y = 1 - crop[3], 1 - crop[1]
        views.shoot(out / f"{name}.png", *view["size"])


# ================================================================ the mod folder
ENTRY = {
    "id": "tower",
    "role": "tower",
    "modelFile": "tower.glb",
    "scale": 1,
    "position": {"lat": LATITUDE, "lon": LONGITUDE, "height": 0, "rotation": AXIS},  # at rotation 0 CesiumJS points a model's +X north
    "replaces": REPLACES,
}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--install", action="store_true")
    parser.add_argument("--views", default="")
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLB already in --out")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    out = wanted.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    path = out / "tower.glb"
    if not wanted.no_build:
        views.clear_scene()
        glb.export([build()], path)
    report = measure_tower(path, out / "tower_measures.json")
    if wanted.views:
        render(path, out, wanted.views.split(","))
    if wanted.install:
        if report.failed:
            raise SystemExit("not installed: a measure failed")
        manifest.install(REPO / "src-tauri" / "mods" / "tc3d-scenery" / "KSFO", "KSFO", path, ENTRY, removes=REMOVES, cameraPosition=EYE)
    if report.failed:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
