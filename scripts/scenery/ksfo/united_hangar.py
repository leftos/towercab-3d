"""KSFO United maintenance hangar: the large flat hangar of the airline's base, 229 by 102 m, with a deep beam over its front doors.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    blender --background --factory-startup --python-exit-code 1 --python scripts/scenery/ksfo/united_hangar.py -- --out .tmp/scenery/ksfo

    --out DIR      where the GLB, united_hangar_measures.json and any stills go
    --views a,b    also render these stills, or "all"; every still whose name begins so
    --draft        do not fail the run when a measure fails, so that a builder sends the files back
    --no-build     measure and render the GLB already in --out
    --install      put the measured GLB and its entry into scenery/KSFO, if every measure passes
    --break NAME   build it wrong on purpose (BREAKS), to look at the fault
    --prove        build every fault of BREAKS in turn, and fail the run unless the gate named beside it fails

How it is put together: body, beam, its tips, piers, leaves, parapets, roof and roof house are one closed shape, with the two open bays of the
front and the one toward the tower as notches in it. What stands under the beam and the fascias comes from one table for each of the three
sides (FRONT, TOWER_END, FAR_END): columns, each with the plane it stands in. Every face between two planes, every head and every jamb follows
from those tables. Roof house, plant and vents belong to that shape too, and the roof is left out under them: a roof that runs on under a box
shows through it as dashes. Only the lamps are shapes of their own. The GLB is then read back from disk and measured.

Axes: metres, Z up, the middle of the hangar on its apron is the origin. +X (u) points to compass bearing 156.8, toward the tower, and
+Y (v) to 66.8, away from the front. The "tower end" is at u 115, the "far end" at u -114.

Sources in the comments: "brief" is docs/modelling/briefs/ksfo-united-hangars.md. L is lidar, M measured in films with solved cameras, F read
off a film by eye, S settled in the brief without a source, "chosen" a choice made here.
"""

import argparse
import math
import sys
from collections.abc import Callable
from itertools import pairwise, product
from pathlib import Path
from typing import NamedTuple

import numpy as np

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, measure, shell, textures, views
from common.mesh import Solid, inside, normalised, to_object

# ---------------------------------------------------------------- where it stands
AXIS = 156.8  # bearing of +X (brief, L)
LATITUDE, LONGITUDE = 37.6361581, -122.3936951  # the origin (brief)
SKIRT = -5.0  # brief

# ---------------------------------------------------------------- outline, beam and parapets
TOWER_U, FAR_U = 114.90, -114.05  # the fascias' faces (L)
FRONT_V, TIP_BACK, BACK_V = -51.00, -46.70, 50.90  # the beam's front, the back of its tips, the north-east wall (L)
TIPS = (-126.0, 124.5)  # u of the beam's two ends (L)
TOP, FOOT, BACK_TOP, OVER_ROOF = 35.10, 26.00, 35.15, 0.40  # parapets; foot of beam and fascias; north-east edge, or so far over the roof (L)
# Width, the tips' too, where the brief has 0.5: a roof begins at least 0.6 behind a wall's face. Fall inward; where it begins on the two long sides.
PARAPET, PARAPET_FALL, DECK_FROM = 0.6, 0.13, 1.5  # brief
CORNER_RAMP = 1.0  # the north-east edge climbs from the fascias' height to its own over this length (chosen)

# ---------------------------------------------------------------- roof: heights along u (L)
ROOF = (
    (-113.5, 33.62), (-106, 33.84), (-100, 34.09), (-62, 35.65), (-22, 34.04), (-16, 33.52), (-11, 32.75), (-2.3, 32.88), (20, 32.82),
    (26, 32.75), (68.5, 34.80), (102.4, 33.15),
)  # fmt: skip
WEDGE = (114.3, 33.86)  # rises again to the tower end's parapet, against dashes: there the real roof lies at 32.65 (brief)
# Behind the beam the lidar has no parapet between the roof and the tips: the roof runs out to the tips' ends, rising a little to both.
STRIP_TOWER, STRIP_FAR = ((102.4, 33.15), (111.0, 32.78), (124.0, 33.17)), (-125.5, 32.88)  # L, measured again for this script
DIP, DIP_V, DIP_U = 0.78, (-45.0, -39.0), (-22.0, -11.0)  # behind the front of the far gable: depth, where it ends along v and along u (L)

# ---------------------------------------------------------------- roof house (L), its windows (M)
HOUSE_U, HOUSE_V, HOUSE_TOP, HOUSE_FALL = (-2.3, 16.95), -31.4, 38.60, 0.018  # top at the tower side; it falls away from the tower (brief)
WINDOWS, WINDOW_Z = ((-30.5, -27.2), (-25.2, -21.6), (-19.0, -17.1)), (36.5, 37.6)
FRONT_WINDOWS, FRONT_WINDOW_Z = ((0.9, 2.9), (5.1, 6.0)), (36.0, 37.2)  # u, in the side toward the front (M, 0.7 m, three frames)
SIDE_PIECE = ((-13.9, -2.3), (33.7, 43.0), 38.20)  # its top goes on falling as the house's does (chosen)

# ---------------------------------------------------------------- what stands on the roof (L): outline or middle, and top in the middle
PLANT = (
    (((-9.4, -47.2), (-6.7, -47.2), (-6.7, -44.7), (-1.5, -44.7), (-1.5, -38.6), (-9.4, -38.6)), 36.25),
    (((-0.3, -38.7), (4.5, -38.7), (4.5, -34.8), (-0.3, -34.8)), 35.95),
    (((5.2, -46.6), (9.2, -46.6), (9.2, -42.7), (5.2, -42.7)), 37.10),
    (((11.6, -46.6), (15.8, -46.6), (15.8, -42.7), (11.6, -42.7)), 37.10),
    (((30.0, -47.2), (33.6, -47.2), (33.6, -40.0), (30.0, -40.0)), 36.80),
    (((-7.9, -29.0), (-5.5, -29.0), (-5.5, -24.3), (-7.9, -24.3)), 36.15),
)
PLANT_BOX = ((-5.5, -3.4), (-44.3, -42.4), 39.10)  # it stands on the first
VENTS = (  # u, v, length along u, width, height over the roof
    (-70.5, -36.0, 2.4, 2.4, 1.25), (-53.2, -36.3, 2.4, 2.4, 1.25), (-70.2, 23.7, 2.4, 2.4, 1.25), (-63.2, -8.3, 2.4, 2.4, 1.25),
    (-36.0, 19.2, 4.5, 2.4, 1.00), (48.8, -33.8, 2.4, 2.4, 1.25), (77.8, -33.0, 2.4, 2.4, 1.25), (45.8, -1.3, 2.4, 2.4, 1.25),
    (92.0, -1.3, 2.4, 2.4, 1.25), (87.2, 32.0, 2.4, 2.4, 1.25), (63.5, -5.0, 1.7, 1.7, 1.25), (67.2, -5.0, 1.7, 1.7, 1.25),
    (56.3, 27.5, 1.7, 1.7, 1.25), (60.0, 27.5, 1.7, 1.7, 1.25), (27.0, 12.0, 2.4, 2.4, 1.25),
)  # fmt: skip
TOP_FALL = 0.02  # a metre, away from the tower: the brief's 0.05 m on a vent of 2.4 m, and steeper than the cab looks down on long boxes too


# ---------------------------------------------------------------- under beam and fascias: what stands there, column by column
class Column(NamedTuple):
    """A stretch of one side: from and to along it, what it is, the plane its face stands in, and how far its head comes down there."""

    start: float
    end: float
    kind: str  # "leaf", "pier", "bay" or "wall", which is flush with the fascia
    face: float
    drop: float


PIER_V, PIER_BACK = -50.60, -47.90  # L
# The four joints between leaves were read again by one script in films and stills of 2:07 and 2:11, which agree within 0.3 m. The brief has them
# at -36.0, -26.2, -15.9 and -5.6, up to 2.4 m or 4 pixels nearer the tower.
FRONT = (  # u and v: joints M, planes L, drops S; the middle pier's drop is chosen, so that the leaf's head beside it closes on it
    Column(-124.3, -112.0, "pier", PIER_V, 0.0),
    Column(-112.0, -49.4, "bay", -25.5, 0.0),
    Column(-49.4, -36.2, "leaf", -50.55, 0.3),
    Column(-36.2, -26.9, "leaf", -49.80, 0.5),
    Column(-26.9, -17.6, "leaf", -49.10, 0.7),
    Column(-17.6, -8.0, "leaf", -48.40, 0.9),
    Column(-8.0, 15.7, "leaf", -47.45, 1.0),
    Column(15.7, 26.6, "pier", PIER_V, 0.15),
    Column(26.6, 111.3, "bay", -25.5, 0.0),
    Column(111.3, 122.7, "pier", PIER_V, 0.0),
)
# The doors toward the tower, half open as on 26 September 2026 (the owner's choice): the last leaf stands before the first. v and u, joints M,
# planes L, the opening's depth that of the front's bays (S). Closed: leaves to -6.3, 21.3 and 49.8 in the planes 112.80, 113.60 and 114.35, their
# drops 1.0, 1.3 / 2.1, which puts its head into the first one's slant, and 0.3.
TOWER_END = (
    Column(PIER_BACK, -34.5, "leaf", 112.80, 1.0),
    Column(-34.5, -6.3, "leaf", 114.35, 0.3),
    Column(-6.3, 49.8, "bay", 89.40, 0.0),
    Column(49.8, BACK_V, "wall", TOWER_U, 0.0),
)
FAR_END = (Column(PIER_BACK, 49.9, "leaf", -113.10, 0.4), Column(49.9, BACK_V, "wall", FAR_U, 0.0))  # L
# The bays (S), in metres behind the plane of beam or fascia: the floor's front edge, flush with the outermost leaf, and where the ceiling begins to
# rise. The floor's heights at that edge and 1 m farther in; the ceiling's rise a metre.
FLOOR_IN, CEILING_IN, FLOOR_TOP, CEILING_RISE = {"front": 0.45, "tower": 0.55}, 4.0, (0.12, 0.30), 0.10
# Seen from the cab the back wall and the floor of the front's bay beside the doors end 1.5 m behind the first leaf, nearly edge-on: both drew dashes
# through it. The back wall turns away, by BACK_TURN a metre about the place the gate looks at, and the floor's last metres rise to the pier.
BACK_TURN, BAY_MIDDLES = 0.05, {-112.0: -80.0, 26.6: 70.0}  # chosen; u of each such bay's start, and where its depth is the brief's
# The side beside the last door toward the tower turns as much, away from the door: straight in, a strip of the floor lay hidden behind it.
FLARED = (-6.3,)  # v of that bay's start
FLOOR_LIFT, FLOOR_LIFT_WIDE = 0.21, 6.0  # chosen: 0.035 a metre, where the cab looks down by 0.028
BAND_TOP, BANDED = 2.25, ("front",)  # the grey-blue foot (L, M), and the sides that have it
FRONT_LINE, END_LINE, SEAM = 0.25, 0.35, 2.9  # width of the joint lines (brief); u of the joint between two leaves in one plane (M, as above)
LINE_TONE, SEAM_TONE = 0.80, 0.50  # brief; where no step helps the line (chosen: the films have it 0.07 to 0.13 darker than the leaf)
LEAF_LINES = {  # from, to, tone: on the leaf that stands farther back, at the step (chosen); the front's fifth and sixth leaf share one plane
    "front": (*((c.start, c.start + FRONT_LINE, LINE_TONE) for c in FRONT[3:7]), (SEAM - FRONT_LINE / 2, SEAM + FRONT_LINE / 2, SEAM_TONE)),
    "tower": tuple((c.end - END_LINE, c.end, LINE_TONE) for c in TOWER_END[:2]),
    "far": (),
}
STEPS_LIT = True  # steps, heads and jambs take the light of the front they stand in

# ---------------------------------------------------------------- lamps (L), their size S
BEAM_LAMPS = (-93.4, -80.3, -67.4, -53.9, -41.2, -28.1, -15.2, -2.1, 10.7, 24.0, 37.1, 50.3, 63.1, 76.3, 89.2, 102.2)
BEAM_LAMP_V, BEAM_LAMP_TOP, HIGH_LAMP = -51.40, 35.75, (-114.9, 36.10)  # the heads' backs; tops; the last one's u and top
TOWER_LAMPS, TOWER_LAMP_U, TOWER_LAMP_TOP = (-3.7, 8.0, 23.7, 37.3, 48.6), 115.10, 35.80
LAMP_WIDE, LAMP_DEEP, LAMP_HIGH, LAMP_FALL = 0.8, 0.5, 0.3, 0.05  # its front is so high; the back is higher by the fall
LENS, ARM, ARM_FOOT, ARM_IN = (0.7, 0.25), 0.15, 34.78, 0.30
LAMP_LEVEL = 0.36  # the brightest channel of a lens at night; 0 turns all lamps off (brief)
LAMP_TINT = (0.32 / 0.36, 0.34 / 0.36, 1.0)

# ---------------------------------------------------------------- paints (brief, "Materials"): base colour and roughness
PAINTS = {
    "wall_white": ("#D9D8D1", 0.60),
    "leaf_cream": ("#D3CEBD", 0.65),
    "roof_grey": ("#D1CDC4", 0.90),
    "foot_blue": ("#808389", 0.60),
    "hangar_floor": ("#77756A", 0.90),
    "plant_grey": ("#ADACA8", 0.60),
    "top_matt": ("#D9D8D1", 0.90),  # tops of parapets, vents, plant and lamps: the brief's nine materials leave one for its "tops 0.90"
    "dark_gap": ("#3B3C3D", 0.90),
    "lamp_lens": ("#6F7376", 0.40),
}
PLANT_TOP = (0.602, 0.601, 0.614)  # turns top_matt into plant_grey (from the two colours, linear)
ROOF_TONE, STRIP_TONE, STRIP_U = 0.92, 1.0, 30.0  # the strip lies between the house and that u (brief)
STREAK_TONE, STREAK_SOFT = 0.96, 3.0  # N (brief)
STREAKS = (((-75.0, -45.0), (15.0, 999.0)), ((68.0, 69.0), (-999.0, 999.0)))  # u and v
EAVES = {"front": (0.80, 1.5), "tower": (0.90, 0.8), "far": (0.80, 1.5)}  # the shade under beam and fascias, and how far down it fades (brief)
RIM_TONE = 0.94  # tops of parapets and vents: at 1.0 they reached L* 80 on a June noon, the most the look guide allows (chosen)
SOFFIT_TONE = 0.60  # the tips' undersides (look guide, the least there)
# Between two leaves; a pier's side in a bay; between the tower end's planes. The brief has 0.55 for the first: in the app's stills that is darker
# than the film of 2:11 and as dark as the one of 2:07, and 0.65 lies between them.
FRONT_STEP, JAMB_TONE, END_STEP = 0.65, 0.55, 0.60
FLOOR_TONES = (1.0, 0.60)  # at the front and at the back (brief)

# ---------------------------------------------------------------- the images, all drawn here (brief, "Images")
PIXELS = 512
# Metres; the tones of its four upright sheets, up to 0.4 L* apart: at the brief's 1 L* they showed as stripes from 300 m.
SHEET_TILE, SHEETS = 4.8, (1.0, 0.988, 0.995, 0.99)
JOINT_WIDE, JOINT_TONE, JOINT_SLOPE = 0.04, 0.94, 0.15  # S; the slope is the relief's steepest
SPOT = (0.125, 0.5)  # the middle of the first sheet, where nothing is drawn: for all that takes no image
ROOF_TILE, CLOUDS, CLOUD_TONE = 9.6, (0.5, 3.0), 0.935  # metres; the clouds' sizes and darkest tone, 2 L* under the palest (N)

# Faults built on purpose: the constants that are changed, and the gates that have to fail.
BREAKS = {
    "wedge left out": ({"WEDGE": (114.3, 32.57)}, ("3", "L2")),
    "tower end in one plane": ({"TOWER_END": tuple(c._replace(face=114.35, drop=0.3) if c.kind == "leaf" else c for c in TOWER_END)}, ("L5",)),
    "opening closed by a leaf": (
        {"TOWER_END": tuple(c._replace(kind="leaf", face=114.35, drop=0.3) if c.kind == "bay" else c for c in TOWER_END)}, ("L5", "L10")
    ),
    "foot band round the ends": ({"BANDED": ("front", "tower", "far", "back")}, ("L8",)),
    "bays closed": ({"FRONT": tuple(c._replace(kind="leaf", face=-50.55, drop=0.3) if c.kind == "bay" else c for c in FRONT)}, ("L7",)),
    "steps lit from their own side": ({"STEPS_LIT": False}, ("L10",)),
    "bay seen edge-on": ({"BACK_TURN": 0.0, "FLOOR_LIFT": 0.0}, ("3",)),
    "lamps at full": ({"LAMP_LEVEL": 1.0}, ("5",)),
}


# ================================================================ heights
def main_roof(u):
    """The roof behind the strip along the front, without its dip."""
    return float(np.interp(u, *zip(*ROOF, WEDGE)))


def dip(u):
    """How deep the roof lies under its table behind the front."""
    return DIP * float(np.interp(u, DIP_U, (1, 0)))


def strip_roof(u):
    """The roof beside the beam, which runs out over the tips."""
    foot = FAR_U + PARAPET
    if u < foot:
        return float(np.interp(u, *zip(STRIP_FAR, (foot, main_roof(foot) - DIP))))
    return float(np.interp(u, *zip(*STRIP_TOWER))) if u > STRIP_TOWER[0][0] else main_roof(u) - dip(u)


def roof(u, v):
    inner, outer = TIP_BACK, TIP_BACK - PARAPET
    if v <= outer:
        return strip_roof(u)
    main = main_roof(u) - dip(u) * float(np.interp(v, DIP_V, (1, 0)))
    return main if v >= inner else strip_roof(u) + (main - strip_roof(u)) * (v - outer) / (inner - outer)


def back_top(u):
    """The north-east edge, which begins at each corner with the fascia's height."""
    from_corner = min(TOWER_U - PARAPET - u, u - FAR_U - PARAPET)
    return TOP + (max(BACK_TOP, main_roof(u) + OVER_ROOF) - TOP) * min(max(from_corner / CORNER_RAMP, 0), 1)


def back_places():
    """u where the slope of the north-east edge changes."""
    found = [end + way * (PARAPET + d) for end, way in ((FAR_U, 1), (TOWER_U, -1)) for d in (0, CORNER_RAMP)]
    over = [(u, z + OVER_ROOF - BACK_TOP) for u, z in ROOF]
    found += [a + (b - a) * p / (p - q) for (a, p), (b, q) in pairwise(over) if p * q < 0]
    return sorted(round(u, 5) for u in (*found, *(u for u, high in over if high > 0)))


def house_top(u):
    return HOUSE_TOP - HOUSE_FALL * (HOUSE_U[1] - u)


# ================================================================ what faces look like
def on_wall(p, centre, axis):
    return p[axis] / SHEET_TILE, p[2] / SHEET_TILE


def on_roof(p, centre, axis):
    return p[0] / ROOF_TILE, p[1] / ROOF_TILE


def on_spot(p, centre, axis):
    return SPOT


def paint(name, tone: float | Callable = 1.0, uv=on_wall, cuts=()):
    """A look for common/shell.py. A name with a side after a bar, "wall_white|front", is lit as that side: see lit_as_told."""
    return name, tone if callable(tone) else (lambda p: tone), False, uv, cuts


def eave(name, side, head, tone=1.0, uv=on_wall):
    """A wall under beam or fascia, a little darker at its head."""
    darkest, fade = EAVES[side]
    shade = lambda p: tone * (darkest + (1 - darkest) * min(max((head - p[2]) / fade, 0), 1))
    return paint(name, shade, uv, ((2, head - fade),))


def band(side, lit="", tone=1.0):
    """The foot of a wall, as a cell for shell.wall, or none on a side without it. lit is "|" and the side whose light it takes."""
    return ((-999, 999, -99, BAND_TOP, paint("foot_blue" + lit, tone, on_spot)),) if side in BANDED else ()


def roof_tone(u, v):
    """The tone of the old streaks: soft at their edges."""
    tone = 1.0
    for (a, b), (c, d) in STREAKS:
        away = max(a - u, u - b, c - v, v - d, 0)
        tone -= (1 - STREAK_TONE) * max(1 - away / STREAK_SOFT, 0)
    return tone


# ================================================================ sides: what stands under beam and fascias
class Side(NamedTuple):
    """One of the three sides. A place on it is t along it, and s inward from the fascia's plane, which grows toward the hangar's middle."""

    name: str
    out: tuple  # its outward direction
    fascia: float
    paint: str  # of its leaves
    step: float  # tone of the upright faces between two planes
    columns: tuple

    def at(self, t, s, *height):
        sign = -1 if sum(self.out) > 0 else 1
        plan = (sign * s, t) if self.out[0] else (t, sign * s)
        return (*plan, *height)

    def inward(self, place):
        """s of a plane given in u or v."""
        return -place if sum(self.out) > 0 else place

    def across(self, way):
        """The direction along the side, for the faces that close it there: way is 1 toward growing t."""
        return (0, way) if self.out[0] else (way, 0)


def sides():
    return {
        "front": Side("front", (0, -1, 0), FRONT_V, "wall_white", FRONT_STEP, FRONT),
        "tower": Side("tower", (1, 0, 0), TOWER_U, "leaf_cream", END_STEP, TOWER_END),
        "far": Side("far", (-1, 0, 0), FAR_U, "leaf_cream", END_STEP, FAR_END),
    }


class Gap(NamedTuple):
    """A part of the open space before a column, seen along the side: s from and to, and its lower and upper edge at both."""

    start: float
    end: float
    low: tuple
    high: tuple

    def between(self, a, b):
        cut = lambda edge: tuple(float(np.interp(s, (self.start, self.end), edge)) for s in (a, b))
        return Gap(a, b, cut(self.low), cut(self.high))


def bay_front(side):
    """s of the front edge of a bay's floor."""
    return side.inward(side.fascia) + FLOOR_IN[side.name]


def bay_edge(side, column, t, s):
    """How far along the side a bay's edge t lies at depth s."""
    return t + (BACK_TURN * max(s - bay_front(side), 0) if t == column.start and t in FLARED else 0.0)


def bay_floor(side, s, lift=0.0):
    front = bay_front(side)
    return float(np.interp(s, (front, front + 1), FLOOR_TOP)) + lift


def bay_lift(column, t):
    """How much higher a bay's floor lies at its edge t."""
    return FLOOR_LIFT if column.start in BAY_MIDDLES and t == column.end else 0.0


def bay_back(side, column, t):
    """s of a bay's back wall. In the front it turns a little away from the tower."""
    return side.inward(column.face) - (BACK_TURN * (t - BAY_MIDDLES[column.start]) if column.start in BAY_MIDDLES else 0.0)


def bay_ceiling(side, s):
    return FOOT + CEILING_RISE * max(s - side.inward(side.fascia) - CEILING_IN, 0)


def gaps(side, column, t):
    """The open space before a column at its edge t, from the plane of the fascia inward."""
    start, face = side.inward(side.fascia), side.inward(column.face)
    if column.kind == "wall":
        return []
    if column.kind != "bay":
        return [Gap(start, face, (SKIRT, SKIRT), (FOOT, FOOT - column.drop))]
    floor, piers = bay_front(side), (PIER_BACK,) if side.name == "front" else ()
    places = (floor, floor + 1, *piers, start + CEILING_IN, bay_back(side, column, t))
    heights = [(bay_floor(side, s, bay_lift(column, t)), bay_ceiling(side, s)) for s in places]
    within = [Gap(a, b, (low, low2), (high, high2)) for (a, b), ((low, high), (low2, high2)) in zip(pairwise(places), pairwise(heights))]
    return [Gap(start, floor, (SKIRT, SKIRT), (FOOT, FOOT)), *within]


def exposed(mine, other):
    """The parts of the open space before one column that the solid of its neighbour closes, and whether each is only the strip over a head."""
    places = sorted({s for gap in (*mine, *other) for s in gap[:2]})
    for a, b in pairwise(places):
        own, theirs = (next((g.between(a, b) for g in found if g.start < (a + b) / 2 < g.end), None) for found in (mine, other))
        if theirs and not own:
            yield theirs, False
        elif theirs and max(p - q for p, q in zip(theirs.high, own.high)) > 1e-4:
            yield Gap(a, b, own.high, theirs.high), True


# ================================================================ the hangar, one closed shape
UP, DOWN = (0, 0, 1), (0, 0, -1)
WHITE, RIM, SOFFIT = paint("wall_white"), paint("top_matt", RIM_TONE, on_spot), paint("wall_white", SOFFIT_TONE, on_spot)
DARK = paint("dark_gap")
INNER_TOP = TOP - PARAPET_FALL
ROOF_V, ROOF_BACK = FRONT_V + DECK_FROM, BACK_V - DECK_FROM  # where the roof begins behind the two long sides
TIP_IN = TIP_BACK - PARAPET
END_IN = {-1: round(FAR_U + PARAPET, 5), 1: round(TOWER_U - PARAPET, 5)}  # the inside of the two fascias' parapets, and of the tips'
TIP_END_IN = {-1: TIPS[0] + PARAPET, 1: TIPS[1] - PARAPET}


class Body:
    """Body, beam, tips, piers, leaves, bays, parapets, roof and roof house."""

    def __init__(self):
        self.shell = shell.Shell("hangar", lambda u: 0.0)
        for side in sides().values():
            for column in side.columns:
                self.column(side, column)
            for one, two in pairwise(side.columns):
                self.joint(side, one, two)
        self.bands_over()
        for way in (-1, 1):
            self.tip(way)
            self.inner_end(way)
        self.back_wall()
        self.bottom()
        self.rims()
        self.roof()
        self.back_edge()
        self.house()

    def panel(self, corners, look, out):
        """A face of three or four corners, as two triangles where the four do not lie in one plane."""
        p = np.array(corners, float)
        if len(p) == 4 and abs(np.linalg.det(p[1:] - p[0])) > 1e-4 * np.linalg.norm(np.cross(p[2] - p[0], p[3] - p[1])):
            self.shell.add(p[[0, 1, 2]], look, out)
            self.shell.add(p[[0, 2, 3]], look, out)
        else:
            self.shell.add(p, look, out)

    def upright(self, ends, heights, out, look, cells=()):
        shell.wall(self.shell, ends, heights, out, (cells, look))

    # ------------------------------------------------------------ under beam and fascias
    def column(self, side, column):
        """The face of one column, down into the ground, and its head up to the fascia's foot."""
        start, face, head = side.inward(side.fascia), side.inward(column.face), FOOT - column.drop
        ends = side.at(column.start, face), side.at(column.end, face)
        if column.kind == "wall":  # the end of the north-east wall, flush with the fascia over it
            self.upright(ends, ((SKIRT, SKIRT), (FOOT, FOOT)), side.out, paint(side.paint), band(side.name))
            return
        if column.kind == "bay":
            self.bay(side, column)
            return
        name = "wall_white" if column.kind == "pier" else side.paint
        lines = LEAF_LINES[side.name] if column.kind == "leaf" else ()
        cells = [(a, b, -99, 99, eave(name, side.name, head, tone, on_spot)) for a, b, tone in lines]
        self.upright(ends, ((SKIRT, SKIRT), (head, head)), side.out, eave(name, side.name, head), (*cells, *band(side.name)))
        look = paint(f"dark_gap|{side.name}") if column.drop else SOFFIT
        edges = [side.at(t, s, h) for t, s, h in self.strip(column, (start, FOOT), (face, head))]
        self.panel(edges, look, (*(0.3 * np.array(side.out[:2])), -1))

    @staticmethod
    def strip(column, one, two):
        """The corners of a face over a column's whole length: t, s and height."""
        return [(column.start, *one), (column.end, *one), (column.end, *two), (column.start, *two)]

    def joint(self, side, one, two):
        """The upright faces between two neighbours, wherever one stands farther out than the other."""
        for way, mine, other in ((1, one, two), (-1, two, one)):
            for gap, over in exposed(gaps(side, mine, one.end), gaps(side, other, one.end)):
                look, cells = self.closing(side, mine, other, gap)
                if over:
                    look, cells = paint(f"dark_gap|{side.name}"), ()
                ends = [side.at(bay_edge(side, two, two.start, s), s) for s in (gap.start, gap.end)]
                self.upright(ends, (gap.low, gap.high), side.across(way), look, cells)

    @staticmethod
    def closing(side, mine, other, gap):
        """The look of such a face: a leaf's step, a pier's jamb, or the dark side of a bay."""
        if other.kind == "bay" and (mine.kind != "pier" or gap.end > PIER_BACK + 1e-6):
            return DARK, ()
        lit, tone = f"|{side.name}", JAMB_TONE if other.kind == "bay" else side.step
        return paint(side.paint + lit, tone, on_spot), band(side.name, lit, tone)

    def bay(self, side, column):
        """An open bay: its floor, whose front is the skirt, the back wall, the ceiling and the level underside before it.

        All are parted at the same depths, so that a side that turns gets no point in the middle of an edge.
        """
        a, b, start = column.start, column.end, side.inward(side.fascia)
        edge, under = bay_front(side), start + CEILING_IN
        at = lambda t, s, h: side.at(bay_edge(side, column, t, s), s, h)
        along = 0 if side.out[0] else 1
        tone = lambda p: float(np.interp(side.inward(p[along]), (edge, side.inward(column.face)), FLOOR_TONES))
        floor = paint("hangar_floor", tone, on_roof)
        for t0, t1 in ((a, b - FLOOR_LIFT_WIDE), (b - FLOOR_LIFT_WIDE, b)):
            rows = [[(t, s, bay_floor(side, s, bay_lift(column, t))) for t in (t0, t1)] for s in (edge, edge + 1, under)]
            rows.append([(t, bay_back(side, column, t), rows[-1][k][2]) for k, t in enumerate((t0, t1))])
            rows = [[at(*p) for p in row] for row in rows]
            front, back = rows[0], rows[-1]
            self.upright([p[:2] for p in front], ((SKIRT, SKIRT), tuple(p[2] for p in front)), side.out[:2], paint("hangar_floor"))
            for one, two in pairwise(rows):
                self.panel([*one, *two[::-1]], floor, UP)
            head = [at(t, s, bay_ceiling(side, s)) for t, s in ((t, bay_back(side, column, t)) for t in (t0, t1))]
            self.upright([p[:2] for p in back], tuple(tuple(p[2] for p in line) for line in (back, head)), side.out[:2], DARK)
            self.panel([at(t0, under, FOOT), at(t1, under, FOOT), *head[::-1]], DARK, DOWN)
        for one, two in pairwise((start, edge, edge + 1, under)):
            self.panel([at(a, one, FOOT), at(b, one, FOOT), at(b, two, FOOT), at(a, two, FOOT)], DARK, DOWN)

    def bands_over(self):
        """The beam's front and the two fascias."""
        whole = ((FOOT, FOOT), (TOP, TOP))
        self.upright(((TIPS[0], FRONT_V), (TIPS[1], FRONT_V)), whole, (0, -1), WHITE)
        for u, way in ((FAR_U, -1), (TOWER_U, 1)):
            self.upright(((u, TIP_BACK), (u, BACK_V)), whole, (way, 0), WHITE)

    def tip(self, way):
        """One end of the beam, which reaches past the body, and the free sides of the pier under it."""
        tip, fascia = (TIPS[1], TOWER_U) if way > 0 else (TIPS[0], FAR_U)
        pier, leaf = (FRONT[-1].end, TOWER_END[0]) if way > 0 else (FRONT[0].start, FAR_END[0])
        whole, free = ((FOOT, FOOT), (TOP, TOP)), ((SKIRT, SKIRT), (FOOT, FOOT))
        self.upright(((tip, FRONT_V), (tip, TIP_BACK)), whole, (way, 0), WHITE)
        self.upright(((fascia, TIP_BACK), (tip, TIP_BACK)), whole, (0, 1), WHITE)
        self.panel([(u, v, FOOT) for u, v in shell.rectangle((pier, tip), (FRONT_V, TIP_BACK))], SOFFIT, DOWN)
        self.panel([(u, v, FOOT) for u, v in shell.rectangle((fascia, pier), (PIER_BACK, TIP_BACK))], SOFFIT, DOWN)
        look, cells = eave("wall_white", "front", FOOT), band("front")
        self.upright(((pier, PIER_V), (pier, PIER_BACK)), free, (way, 0), look, cells)
        self.upright(((fascia, PIER_BACK), (pier, PIER_BACK)), free, (0, 1), look, cells)
        # Beside the first leaf the pier's back runs in under the head there.
        self.upright(((fascia, PIER_BACK), (leaf.face, PIER_BACK)), ((SKIRT, SKIRT), (FOOT, FOOT - leaf.drop)), (0, 1), look, cells)

    # ------------------------------------------------------------ north-east side and underside
    def back_wall(self):
        """The plain wall along the north-east side, with the house's wall over it in the same plane."""
        low = BAND_TOP if "back" in BANDED else SKIRT
        (a, b), places = HOUSE_U, back_places()
        edge = lambda found: [(u, BACK_V, back_top(u)) for u in found]
        top = [*edge([FAR_U, *(u for u in places if u < a), a]), (a, BACK_V, house_top(a)), (b, BACK_V, house_top(b))]
        top += edge([b, *(u for u in places if u > b), TOWER_U])
        look = paint("leaf_cream")
        self.shell.add([(FAR_U, BACK_V, low), (TOWER_U, BACK_V, low), *top[::-1]], look, (0, 1, 0))
        if low > SKIRT:
            self.upright(((FAR_U, BACK_V), (TOWER_U, BACK_V)), ((SKIRT, SKIRT), (low, low)), (0, 1), look, band("back"))

    def bottom(self):
        """The underside, deep in the ground."""
        ring = []
        for column in FRONT:
            face = FRONT_V + FLOOR_IN["front"] if column.kind == "bay" else column.face
            ring += [(column.start, face), (column.end, face)]
        ring.append((FRONT[-1].end, PIER_BACK))
        ring += [(TOWER_U - FLOOR_IN["tower"] if c.kind == "bay" else c.face, v) for c in TOWER_END for v in (c.start, c.end)]
        ring += [(c.face, v) for c in FAR_END[::-1] for v in (c.end, c.start)]
        ring.append((FRONT[0].start, PIER_BACK))
        ring = [(*p, SKIRT) for k, p in enumerate(ring) if math.dist(p, ring[k - 1]) > 1e-6]
        self.shell.add(ring, paint("wall_white", uv=on_spot), DOWN)

    # ------------------------------------------------------------ parapets
    def rims(self):
        """The tops of all parapets but the north-east one, falling inward, and the leaning inside of the front one."""
        out, inner = lambda u, v: (u, v, TOP), lambda u, v: (u, v, INNER_TOP)
        inside = FRONT_V + PARAPET
        low, high = TIP_END_IN[-1], TIP_END_IN[1]
        self.panel([out(TIPS[0], FRONT_V), out(TIPS[1], FRONT_V), inner(high, inside), inner(low, inside)], RIM, UP)
        for way in (-1, 1):
            tip, fascia = (TIPS[1], TOWER_U) if way > 0 else (TIPS[0], FAR_U)
            far, near = TIP_END_IN[way], END_IN[way]
            self.panel([out(tip, FRONT_V), out(tip, TIP_BACK), inner(far, TIP_IN), inner(far, inside)], RIM, UP)
            self.panel([out(tip, TIP_BACK), out(fascia, TIP_BACK), inner(near, TIP_IN), inner(far, TIP_IN)], RIM, UP)
            self.panel([out(fascia, TIP_BACK), out(fascia, BACK_V), inner(near, BACK_V - PARAPET), inner(near, TIP_IN)], RIM, UP)
        for a, b in pairwise([u for u in roof_places() if low <= u <= high]):
            foot = [(u, ROOF_V, roof(u, ROOF_V)) for u in (b, a)]
            self.panel([inner(a, inside), inner(b, inside), *foot], WHITE, (0, 1, 0.3))

    def inner_end(self, way):
        """The inside of one tip's parapets, and of the fascia's parapet from there to the north-east side."""
        far, near, inside = TIP_END_IN[way], END_IN[way], FRONT_V + PARAPET
        lines = [(far, (inside, INNER_TOP), (ROOF_V, roof(far, ROOF_V))), (far, (ROOF_V, roof(far, ROOF_V)), (TIP_IN, roof(far, TIP_IN)))]
        places = [TIP_IN, *(v for v in ROOF_ROWS if v > TIP_IN)]
        lines += [(near, *((v, roof(near, v)) for v in pair)) for pair in pairwise(places)]
        lines.append((near, (ROOF_BACK, roof(near, ROOF_BACK)), (BACK_V - PARAPET, INNER_TOP)))
        for u, (v0, low), (v1, high) in lines:
            self.upright(((u, v0), (u, v1)), ((low, high), (INNER_TOP, INNER_TOP)), (-way, 0), WHITE)
        feet = roof(near, TIP_IN), roof(far, TIP_IN)
        self.upright(((near, TIP_IN), (far, TIP_IN)), (feet, (INNER_TOP, INNER_TOP)), (0, -1), WHITE)

    def back_edge(self):
        """The north-east parapet on both sides of the house: its top, and its leaning inside down to the roof."""
        (a, b), inside = HOUSE_U, BACK_V - PARAPET
        out, inner = lambda u: (u, BACK_V, back_top(u)), lambda u: (u, inside, back_top(u) - PARAPET_FALL)
        for corner, end, run in ((FAR_U, END_IN[-1], (END_IN[-1], a)), (TOWER_U, END_IN[1], (b, END_IN[1]))):
            self.panel([out(corner), out(end), inner(end)], RIM, UP)
            places = [u for u in roof_places(back_places()) if run[0] - 1e-6 <= u <= run[1] + 1e-6]
            for u0, u1 in pairwise(places):
                self.panel([out(u0), out(u1), inner(u1), inner(u0)], RIM, UP)
                self.panel([inner(u0), inner(u1), *((u, ROOF_BACK, roof(u, ROOF_BACK)) for u in (u1, u0))], WHITE, (0, -1, 0.3))

    # ------------------------------------------------------------ roof and house
    def roof(self):
        """The roof in cells, cut where its slope or its tone changes. It leaves open the places of the house and of all that stands on it."""
        things = on_the_roof()
        holes = [shell.rectangle(HOUSE_U, (HOUSE_V, ROOF_BACK)), *(thing.outline for thing in things)]
        for thing in things:
            self.stand(thing)
        for v0, v1 in pairwise(ROOF_ROWS):
            low, high = (end[way] for end in (TIP_END_IN if v1 < TIP_IN + 1e-6 else END_IN,) for way in (-1, 1))
            for u0, u1 in pairwise([u for u in roof_places() if low - 1e-6 <= u <= high + 1e-6]):
                u, v = (u0 + u1) / 2, (v0 + v1) / 2
                base = STRIP_TONE if HOUSE_U[1] < u < STRIP_U and v > DIP_V[1] else ROOF_TONE
                look = paint("roof_grey", lambda p, base=base: base * roof_tone(p[0], p[1]), on_roof)
                self.cover(shell.rectangle((u0, u1), (v0, v1)), roof, look, holes)

    def cover(self, outline, height, look, holes=()):
        """A level or sloping face over an outline of square corners, without the places of what stands on it."""
        near = [h for h in holes if all(min(p[k] for p in h) < max(p[k] for p in outline) - 1e-6 for k in (0, 1))]
        near = [h for h in near if all(max(p[k] for p in h) > min(p[k] for p in outline) + 1e-6 for k in (0, 1))]
        cuts = []
        for k in (0, 1):
            low, high = min(p[k] for p in outline), max(p[k] for p in outline)
            cuts.append(sorted({low, high, *(p[k] for shape in (outline, *near) for p in shape if low < p[k] < high)}))
        for u, v in product(pairwise(cuts[0]), pairwise(cuts[1])):
            middle = sum(u) / 2, sum(v) / 2
            if inside(middle, outline) and not any(inside(middle, h) for h in near):
                self.panel([(*p, height(*p)) for p in shell.rectangle(u, v)], look, UP)

    def stand(self, thing):
        """A box on the roof: its sides from the roof up, cut where the roof bends, and its top."""
        base, top = thing.base, thing.top
        for a, b in pairwise([*thing.outline, thing.outline[0]]):
            axis = 0 if abs(b[0] - a[0]) > abs(b[1] - a[1]) else 1
            if axis == 1 and a[0] == HOUSE_U[0]:  # against the house
                continue
            low, high = sorted((a[axis], b[axis]))
            cuts = *(roof_places() if axis == 0 else ROOF_ROWS), *(p[axis] for hole in thing.holes for p in hole)
            places = [low, *sorted({x for x in cuts if low < x < high}), high]
            spot = lambda x, a=a, axis=axis: (x, a[1]) if axis == 0 else (a[0], x)
            for p, q in pairwise([spot(x) for x in places]):
                self.upright((p, q), ((base(*p), base(*q)), (top(*p), top(*q))), (b[1] - a[1], a[0] - b[0]), thing.sides)
        self.cover(thing.outline, top, thing.lid, thing.holes)

    def house(self):
        """The roof house, from the roof up. On the north-east side it stands in the wall's own plane."""
        edge_v, pane = BACK_V - PARAPET, paint("dark_gap", uv=on_spot)
        windows, front = ([(*w, *z, pane) for w in found] for found, z in ((WINDOWS, WINDOW_Z), (FRONT_WINDOWS, FRONT_WINDOW_Z)))
        for u, way in zip(HOUSE_U, (-1, 1)):
            top, low, (a, b), beside = house_top(u), main_roof(u), SIDE_PIECE[1], SIDE_PIECE[2]
            line = [((HOUSE_V, low), (ROOF_BACK, low))]
            if way < 0:  # the side piece stands before this wall
                line = [((HOUSE_V, low), (a, low)), ((a, beside), (b, beside)), ((b, low), (ROOF_BACK, low))]
            edge = (edge_v, back_top(u) - PARAPET_FALL)
            for (v0, one), (v1, two) in [*line, ((ROOF_BACK, low), edge), (edge, (BACK_V, back_top(u)))]:
                self.upright(((u, v0), (u, v1)), ((one, two), (top, top)), (way, 0), WHITE, windows if way > 0 else ())
        a, b = HOUSE_U
        self.upright(((a, HOUSE_V), (b, HOUSE_V)), ((main_roof(a), main_roof(b)), (house_top(a), house_top(b))), (0, -1), WHITE, front)
        top = [(u, v, house_top(u)) for u, v in shell.rectangle(HOUSE_U, (HOUSE_V, BACK_V))]
        self.panel(top, paint("roof_grey", ROOF_TONE, on_roof), UP)

    def solid(self):
        return lit_as_told(self.shell.solid())


ROOF_ROWS = (ROOF_V, TIP_IN, TIP_BACK, *DIP_V, HOUSE_V, STREAKS[0][1][0] - STREAK_SOFT, STREAKS[0][1][0], ROOF_BACK)


def roof_places(more=()):
    """u where the roof is cut: its bends, the house, the ends of dip, strip and streaks, and more."""
    found = {*TIP_END_IN.values(), *END_IN.values(), *DIP_U, *HOUSE_U, SIDE_PIECE[0][0], STRIP_U, *more, *(u for u, _ in (*ROOF[1:], *STRIP_TOWER))}
    found |= {u + d for (a, b), _ in STREAKS for u, d in ((a, -STREAK_SOFT), (a, 0), (b, 0), (b, STREAK_SOFT))}
    return sorted({round(u, 5) for u in found})


def lit_as_told(solid):
    """Gives the faces whose look names a side that side's normal, so that they are as light as the front they stand in.

    A twentieth of a face's own direction stays in: the shared gate refuses a normal at right angles to its face.
    """
    ways = {name: np.array(side.out, float) for name, side in sides().items()}
    for k, (ids, material, uvs, normals, shades) in enumerate(solid.triangles):
        name, _, side = material.partition("|")
        if side and STEPS_LIT:
            normals = [normalised(ways[side] + 0.05 * np.asarray(n)) for n in normals]
        solid.triangles[k] = (ids, name, uvs, normals, shades)
    return solid


# ================================================================ what stands on the roof, and the lamps
class Thing(NamedTuple):
    """A box on the roof: its outline, anticlockwise with square corners, what it stands on, its top, and the looks of its sides and top."""

    outline: tuple
    base: Callable
    top: Callable
    sides: tuple
    lid: tuple
    holes: tuple = ()  # outlines of what stands on it


def falling(outline, height):
    """A top that falls away from the tower and has the given height in the middle."""
    middle = (min(u for u, _ in outline) + max(u for u, _ in outline)) / 2
    return lambda u, v: height + TOP_FALL * (u - middle)


def on_the_roof():
    """The house's side piece, plant and vents. The first plant and the box on it are white, the others grey (M, three frames)."""
    grey, lid = paint("plant_grey"), paint("top_matt", lambda p: np.array(PLANT_TOP), on_spot)
    u, v, beside = SIDE_PIECE
    top = lambda x, y: beside - HOUSE_FALL * (HOUSE_U[0] - x)
    things = [Thing(shell.rectangle(u, v), roof, top, WHITE, paint("roof_grey", ROOF_TONE, on_roof))]
    u, v, high = PLANT_BOX
    box = shell.rectangle(u, v)
    for k, (outline, height) in enumerate(PLANT):
        looks = (grey, lid, ()) if k else (WHITE, RIM, (box,))
        things.append(Thing(outline, roof, falling(outline, height), *looks))
    things.append(Thing(box, things[1].top, falling(box, high), WHITE, RIM))
    for u, v, long, wide, high in VENTS:
        outline = shell.rectangle((u - long / 2, u + long / 2), (v - wide / 2, v + wide / 2))
        things.append(Thing(outline, roof, falling(outline, roof(u, v) + high), WHITE, RIM))
    return things


def build_lamp(place, top, parapet):
    """A lamp's head, whose underside and front are lens, and its arm, which ends inside the parapet.

    place(a, o, h) is the point a along the side, o out from the head's back, at height h. parapet is o of the parapet's face.
    """
    head, arm, low = Solid("lamp"), Solid("lamp arm"), top - LAMP_FALL - LAMP_HIGH
    half, deep = LAMP_WIDE / 2, LAMP_DEEP
    out, along = (np.subtract(place(*p), place(0, 0, 0)) for p in ((0, 1, 0), (1, 0, 0)))

    def face(corners, look, facing, tone=1.0):
        n = len(corners)
        head.face([place(*p) for p in corners], look, [SPOT] * n, None, [tone] * n, facing)

    front = [(-half, deep, low), (half, deep, low), (half, deep, low + LAMP_HIGH), (-half, deep, low + LAMP_HIGH)]
    back = [(-half, 0, low), (half, 0, low), (half, 0, top), (-half, 0, top)]
    middle = low + LAMP_HIGH / 2
    lens = [(a * LENS[0] / 2, deep, middle + b * LENS[1] / 2) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for k in range(4):
        face([front[k], front[(k + 1) % 4], lens[(k + 1) % 4], lens[k]], "plant_grey", out)
    face(lens, "lamp_lens", out)
    face(back, "plant_grey", -out)
    face([*front[:2], *back[1::-1]], "lamp_lens", DOWN)
    face([*front[2:], back[3], back[2]], "top_matt", UP, np.array(PLANT_TOP))
    for i, way in ((0, -1), (1, 1)):
        face([front[i], front[3 - i], back[3 - i], back[i]], "plant_grey", way * along)
    # The arm: a slanting bar from just inside the head's back to the inside of the parapet.
    line = [(0.05, low + 0.13), (parapet - ARM_IN, ARM_FOOT), (parapet - ARM_IN, ARM_FOOT + ARM), (0.05, low + 0.13 + ARM)]
    rings = [[np.array(place(a, o, h)) for o, h in line] for a in (-ARM / 2, ARM / 2)]
    inside = np.mean(rings, axis=(0, 1))
    faces = [*rings, *([rings[0][k], rings[0][(k + 1) % 4], rings[1][(k + 1) % 4], rings[1][k]] for k in range(4))]
    for corners in faces:
        arm.face(corners, "plant_grey", [SPOT] * 4, None, 1.0, np.mean(corners, axis=0) - inside)
    return [head, arm]


def build_lamps():
    beam = [(u, BEAM_LAMP_TOP) for u in BEAM_LAMPS] + [HIGH_LAMP]
    solids = [build_lamp(lambda a, o, h, u=u: (u + a, BEAM_LAMP_V - o, h), top, BEAM_LAMP_V - FRONT_V) for u, top in beam]
    solids += [build_lamp(lambda a, o, h, v=v: (TOWER_LAMP_U + o, v + a, h), TOWER_LAMP_TOP, TOWER_U - TOWER_LAMP_U) for v in TOWER_LAMPS]
    return [part for lamp in solids for part in lamp]


# ================================================================ the images
def draw_sheets():
    """Upright wall sheets: the colour, which multiplies the paint, and the relief of the joints between them."""
    wide = SHEET_TILE / len(SHEETS)
    place = (np.arange(PIXELS) + 0.5) * SHEET_TILE / PIXELS
    from_joint = np.abs((place + wide / 2) % wide - wide / 2)
    tone = np.array(SHEETS)[(place // wide).astype(int)]
    tone = tone * (1 - (1 - JOINT_TONE) * np.clip((JOINT_WIDE / 2 + 0.005 - from_joint) / 0.01, 0, 1))
    groove = -JOINT_SLOPE * JOINT_WIDE / np.pi * (1 + np.cos(np.pi * np.minimum(from_joint / JOINT_WIDE, 1)))
    colour, relief = (np.tile(row, (PIXELS, 1)) for row in (textures.to_srgb(tone), groove))
    return np.dstack([colour] * 3), textures.normal_map(relief, SHEET_TILE, SHEET_TILE)


def draw_clouds():
    """Soft clouds on the roof. They are made of waves that fit the tile, so it wraps both ways."""
    waves = np.hypot(*np.meshgrid(np.fft.fftfreq(PIXELS) * PIXELS, np.fft.fftfreq(PIXELS) * PIXELS)) / ROOF_TILE  # a metre
    strength = np.where((waves >= 1 / CLOUDS[1]) & (waves <= 1 / CLOUDS[0]), 1 / np.maximum(waves, 0.1), 0)
    noise = np.fft.ifft2(np.fft.fft2(np.random.default_rng(702).normal(size=(PIXELS, PIXELS))) * strength).real
    tone = CLOUD_TONE + (1 - CLOUD_TONE) * (noise - noise.min()) / np.ptp(noise)
    return np.dstack([textures.to_srgb(tone)] * 3)


# ================================================================ the model
def make_materials():
    colour, relief = draw_sheets()
    sheets = {"base": textures.image("wall_sheets_colour", colour), "normal": textures.image("wall_sheets_relief", relief, data=True)}
    drawn = {
        "wall_white": sheets,
        "leaf_cream": sheets,
        "roof_grey": {"base": textures.image("roof_clouds_colour", draw_clouds())},
        "lamp_lens": {"glow": tuple(LAMP_LEVEL * c for c in LAMP_TINT)},
    }
    return {name: textures.material(name, colour, rough, **drawn.get(name, {})) for name, (colour, rough) in PAINTS.items()}


def check_tones(solids):
    """Stops the build at a vertex colour over 1: the exporter cuts it to 1 without a word."""
    for solid in solids:
        for ids, material, *_, shades in solid.triangles:
            if max(np.max(shade) for shade in shades) > 1 + 1e-6:
                raise ValueError(f"tone over 1 on {material} of {solid.name} at {np.round(solid.points[ids[0]], 2)}")


def write(path):
    """Builds the model into a GLB."""
    views.clear_scene()
    solids = [Body().solid(), *build_lamps()]
    check_tones(solids)
    counts = {}
    for solid in solids:
        counts[solid.name] = counts.get(solid.name, 0) + len(solid.triangles)
    print("PARTS, triangles", counts)
    glb.export([to_object("ksfo united hangar", solids, make_materials())], path)


# ================================================================ measures: the brief's gates, on the file read back from disk
LIDAR, FILM = 0.05, 0.10  # how near a part has to be to its number: L parts, M parts (brief)
CAB = {"flattening on": (2413.1, -82.9, 63.97), "off": (2413.1, -82.9, 63.20)}  # the controller's eye (brief)
FOCAL = {60: 1663, 15: 7292}  # pixels, in a window 1920 wide (look guide)
NEAREST, FARTHEST = 0.15, 12.0  # how far behind what hides it an edge counts (as at KOAK; without the wedge dashes reach 11 m, brief)
DASHES_LEFT = (  # places of u, v and height that the first measure names and the sampling after it clears: no pixel changes there
    ((113.0, 124.6), (-51.1, -46.6), (32.8, 35.2)),  # the rims round the south tip, white behind its white end
    ((-42.0, 74.0), (-51.1, -49.4), (34.5, 35.2)),  # the front parapet's inside behind the crest of the first ridge and of the second
    ((64.0, 114.4), (49.3, 51.0), (33.5, 35.3)),  # the north-east parapet, white behind the fascia
    ((-56.0, -51.9), (-37.6, -35.0), (35.0, 35.7)),  # the roof beside two vents
    ((68.0, 73.5), (-34.5, -31.0), (34.5, 34.9)),
    ((105.2, 111.4), (-51.1, -27.0), (-0.1, 0.6)),  # the bay's floor beside the pier, and its front behind the pier's foot
)


class Gates:
    def __init__(self, path):
        self.model = glb.Glb(path)
        self.report, self.probe = measure.Report(), measure.Probe(self.model)
        p = self.model.corners
        self.normal = normalised(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]))
        self.names = np.array([m["name"] for m in self.model.materials])[self.model.material]
        self.brightness = self.lit()
        self.parts = measure.shells(self.model)
        self.whole = set(max((part["triangles"] for part in self.parts), key=len).tolist())  # the hangar; lamps and arms are the other shapes

    def lit(self):
        """About how light each face is at 10:00, L*: enough to tell which dash would be seen."""
        base = [np.dot(m["pbrMetallicRoughness"].get("baseColorFactor", (1, 1, 1))[:3], (0.2126, 0.7152, 0.0722)) for m in self.model.materials]
        turn, high = np.radians(MORNING)
        sun = np.array([np.cos(high) * np.cos(turn), np.cos(high) * np.sin(turn), np.sin(high)])
        normal = self.model.normals.mean(1)
        light = 0.12 + 0.62 * np.maximum(normal @ sun, 0) + 0.06 * np.maximum(normal[:, 2], 0)
        return 116 * np.cbrt(np.maximum(np.array(base)[self.model.material] * self.model.colours.mean((1, 2)) * light, 0.009)) - 16

    def met(self, start, way, axis):
        """Where a ray meets the model along one axis, the material there and its tone."""
        hit = self.probe.hit(start, way)
        if hit is None:
            return -999.0, None, 0.0
        weights = np.linalg.lstsq(np.column_stack(self.model.corners[hit[2]]), hit[0], rcond=None)[0]
        return float(hit[0][axis]), hit[1], float(np.mean(weights @ self.model.colours[hit[2]]))

    def place(self, name, got, target, near, paint_name=None):
        """Within reach of its number and, where a paint is named, of that paint; else far off."""
        name = f"{name}, {paint_name}" if paint_name else name
        self.report.near(name, got[0] if paint_name in (None, got[1]) else -999.0, target, near)

    def down(self, u, v):
        return self.met((u, v, 60), (0, 0, -1), 2)

    def ahead(self, u, h):
        return self.met((u, -60, h), (0, 1, 0), 1)

    def end(self, way, v, h):
        return self.met((135 * way, v, h), (-way, 0, 0), 0)

    def back(self, u, h):
        return self.met((u, 70, h), (0, -1, 0), 1)

    def extent(self):
        kept = sorted(self.whole)
        p = self.model.corners[kept].reshape(-1, 3)
        for name, axis, low, high in (("u", 0, *TIPS), ("v", 1, FRONT_V, BACK_V), ("h", 2, SKIRT, 39.10)):
            self.report.near(f"L1 lowest {name} without lamps", p[:, axis].min(), low, LIDAR)
            self.report.near(f"L1 highest {name} without lamps", p[:, axis].max(), high, LIDAR)
        feet = [z for z in (self.model.corners[q["triangles"]][:, :, 2].min() for q in self.parts) if z < 10]
        self.report.at_most("2 highest foot of what stands on the ground", max(feet), SKIRT)
        self.report.near("2 materials named obstruction_light", sum(m["name"] == "obstruction_light" for m in self.model.materials), 0, 0)

    def is_lamp(self, part):
        return "lamp_lens" in self.names[part["triangles"]]

    def roofs(self):
        for u, v, z in (
            (-100, 5, 34.09), (-62, 5, 35.65), (-40, 5, 34.77), (44, 5, 33.62), (68.5, 5, 34.80), (90, 5, 33.75), (102.4, 5, 33.15),
            (108, 5, 33.49), (-62, -48, 34.87), (-62, -42, 35.26),
        ):  # fmt: skip
            self.place(f"L2 roof at u {u}, v {v}", self.down(u + 1e-3, v), z, LIDAR, "roof_grey")
        for u, v, z in ((16, 0, 38.58), (7, 0, 38.42), (-1.5, 0, 38.27)):
            self.place(f"L3 house at u {u}", self.down(u, v), z, LIDAR, "roof_grey")
        for name, u, v, z in (("1", -7, -40, 36.25), ("3", 7.2, -44.6, 37.10), ("5", 31.8, -43.6, 36.80)):
            self.place(f"L3 plant {name}", self.down(u, v), z, 0.06, "top_matt")

    def parapets(self):
        middle, inward = self.model.corners.mean(1), []
        for name, axis, face, wide, way in (
            ("front", 1, FRONT_V, PARAPET, 1), ("north-east", 1, BACK_V, PARAPET, -1), ("tower end", 0, TOWER_U, PARAPET, -1),
            ("far end", 0, FAR_U, PARAPET, 1), ("tower tip", 0, TIPS[1], PARAPET, -1), ("far tip", 0, TIPS[0], PARAPET, 1),
            ("tips' back", 1, TIP_BACK, PARAPET, -1),
        ):  # fmt: skip
            here = (self.names == "top_matt") & (middle[:, 2] > TOP - PARAPET_FALL) & (np.abs(middle[:, axis] - face - way * wide / 2) < wide / 2)
            here &= np.abs(self.normal[:, axis]) > np.abs(self.normal[:, 1 - axis])
            here &= np.ptp(self.model.corners[:, :, 2], axis=1) < 1.5
            falls = np.degrees(np.arctan2(way * self.normal[here, axis], self.normal[here, 2]))
            inward.append(falls.min() if len(falls) else -90)
            self.report.at_least(f"L4 flattest fall inward of the {name} parapet's top, degrees", inward[-1], 10)
        for u, z in ((-62, 36.05), (90, 35.15)):
            self.place(f"L4 north-east edge at u {u}", self.down(u, BACK_V - 0.002), z, LIDAR, "top_matt")

    def ends(self):
        for v, u in ((-40, 112.8), (-30, 114.35), (-10, 114.35)):
            self.place(f"L5 tower end at v {v}, h 15", self.end(1, v, 15), u, LIDAR, "leaf_cream")
        for v in (-40, 0, 45):
            self.place(f"L5 tower end at v {v}, h 30", self.end(1, v, 30), TOWER_U, LIDAR, "wall_white")
        for v in (0, 10, 40):
            self.place(f"L5 opening toward the tower at v {v}, h 15", self.end(1, v, 15), 89.4, LIDAR, "dark_gap")
        for v, paint_name in ((-40, "dark_gap"), (-30, "leaf_cream"), (10, "dark_gap")):
            self.report.near(f"L5 at v {v}, h 25.5 is {paint_name}", int(self.end(1, v, 25.5)[1] == paint_name), 1, 0)
        self.place("L6 far end at h 15", self.end(-1, 0, 15), -113.10, LIDAR, "leaf_cream")
        self.place("L6 far end at h 30", self.end(-1, 0, 30), FAR_U, LIDAR, "wall_white")
        for u in (-90, 0, 90):
            for h in (10, 30):
                self.place(f"L6 north-east side at u {u}, h {h}", self.back(u, h), BACK_V, LIDAR, "leaf_cream")

    def front(self):
        table = ((-118, -50.60), (21, -50.60), (117, -50.60), (-42, -50.55), (-31, -49.80), (-21, -49.10), (-10, -48.40), (0, -47.45), (10, -47.45))
        for u, v in table:
            self.place(f"L7 front at u {u}, h 15", self.ahead(u, 15), v, LIDAR, "wall_white")
        for u in (-80, 70):
            self.place(f"L7 bay at u {u}, h 15", self.ahead(u, 15), -25.5, LIDAR, "dark_gap")
        for u in (*(u for u, _ in table), -80, 70, -125, 124):
            self.place(f"L7 beam at u {u}, h 30", self.ahead(u, 30), FRONT_V, LIDAR, "wall_white")
        for u in (-118, -42, -10, 21, 117):
            for h, paint_name in ((1.2, "foot_blue"), (2.6, "wall_white")):
                self.report.near(f"L8 at u {u}, h {h} is {paint_name}", int(self.ahead(u, h)[1] == paint_name), 1, 0)
        others = [self.end(way, v, 1.2) for way in (-1, 1) for v in (-45, -30, 10, 40, 50.4)] + [self.back(u, 1.2) for u in (-90, 0, 90)]
        self.report.near("L8 places with a foot band at the ends and the north-east side", sum(p == "foot_blue" for _, p, _ in others), 0, 0)
        for u in (-80, 70):
            self.place(f"L9 floor at u {u}", self.met((u, -30, 10), (0, 0, -1), 2), 0.30, LIDAR, "hangar_floor")
            for v, h in ((-46, 26.1), (-26, 28.1)):
                self.place(f"L9 ceiling at u {u}, v {v}", self.met((u, v, 10), (0, 0, 1), 2), h, 0.10, "dark_gap")

        self.place("L9 floor toward the tower", self.met((100, 20, 10), (0, 0, -1), 2), 0.30, LIDAR, "hangar_floor")
        for u, h in ((110, 26.09), (91, 27.99)):
            self.place(f"L9 ceiling toward the tower at u {u}", self.met((u, 20, 10), (0, 0, 1), 2), h, 0.10, "dark_gap")

    def steps(self):
        """L10: how the steps, heads and jambs are lit. Each side gives its outward direction and where its columns lie."""
        p, n = self.model.corners, self.normal
        low, high, painted = p.min(1), p.max(1), np.isin(self.names, ("wall_white", "leaf_cream", "foot_blue"))
        for name, axis, way, (near, deep), (a, b) in (
            ("front", 1, -1, (FRONT_V, -47.4), (-112.1, 111.4)), ("tower end", 0, 1, (112.7, TOWER_U), (-47.8, 49.9)),
            ("far end", 0, -1, (FAR_U, -113.0), (-47.8, 50.0)),
        ):  # fmt: skip
            t = 1 - axis
            here = (low[:, axis] > near - 1e-3) & (high[:, axis] < deep + 1e-3) & (low[:, t] > a) & (high[:, t] < b) & (high[:, 2] < FOOT + 1e-3)
            steps = here & painted & (np.abs(n[:, t]) > 0.99)
            heads = here & (self.names == "dark_gap") & (n[:, 2] < -0.1) & (np.abs(n[:, 2]) < 0.99)
            for what, found in (("steps and jambs", steps), ("heads", heads)):
                along = self.model.normals[found][:, :, axis] * way
                lit = (along.min(1) > 0.99).sum() / found.sum() if found.any() else 0.0
                self.report.near(f"L10 {what} of the {name} lit as it, of {int(found.sum())} triangles", lit, 1, 0)

    @staticmethod
    def runs(flags):
        return sum(b and not a for a, b in pairwise([False, *flags]))

    def counts(self):
        across = np.arange(-49.3, 15.65, 0.05)
        leaves = [paint_name == "wall_white" and tone > 0.9 for _, paint_name, tone in (self.ahead(u, 12) for u in across)]
        ends = [paint_name == "leaf_cream" and tone > 0.9 for _, paint_name, tone in (self.end(1, v, 12) for v in np.arange(-47.8, 49.75, 0.05))]
        self.report.near("L10 leaves of front and tower end", self.runs(leaves) + self.runs(ends), 8, 0)
        self.report.near("L10 bays", self.runs([abs(self.ahead(u, 15)[0] + 25.5) < LIDAR for u in np.arange(-125, 124, 0.5)]), 2, 0)
        opening = self.runs([abs(self.end(1, v, 15)[0] - 89.4) < LIDAR for v in np.arange(-47.5, 50.5, 0.5)])
        self.report.near("L10 openings toward the tower", opening, 1, 0)
        house = [self.end(1, v, 37.0) for v in np.arange(-31.3, 50, 0.1)]
        self.report.near("L10 windows", self.runs([p == "dark_gap" and abs(u - HOUSE_U[1]) < LIDAR for u, p, _ in house]), 3, 0)
        house = [self.met((u, HOUSE_V - 1.5, 36.6), (0, 1, 0), 1) for u in np.arange(HOUSE_U[0] + 0.1, HOUSE_U[1], 0.1)]  # from behind the plant
        self.report.near("L10 windows toward the front", self.runs([p == "dark_gap" and abs(v - HOUSE_V) < LIDAR for v, p, _ in house]), 2, 0)
        found = 0
        for u, v, long, wide, high in VENTS:
            over = lambda x, y: self.down(x, y)[0] - roof(x, y)
            beside = [over(u + a * (long / 2 + 0.1), v + b * (wide / 2 + 0.1)) for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1))]
            found += abs(over(u, v) - high) < LIDAR and max(map(abs, beside)) < LIDAR
        self.report.near("L10 vents", found, 15, 0)
        self.report.near("L10 lamps", sum(self.is_lamp(part) for part in self.parts), 22, 0)

    def tones(self):
        """Gate 4, as far as it can be counted; that no image holds a letter follows from how they are drawn."""
        self.report.at_most("4 highest tone in the file", float(self.model.colours.max()), 1.0)

    def glow(self):
        lit = {m["name"]: max(m.get("emissiveFactor", (0,))) for m in self.model.materials}
        self.report.near("5 materials other than lamp_lens that glow", sum(v > 0 for name, v in lit.items() if name != "lamp_lens"), 0, 0)
        self.report.at_most("5 brightest channel of a lens", lit["lamp_lens"], 0.3601)

    def standing(self):
        """No piece floats: each cuts into another, and by way of others into the hangar."""
        trees = [measure.BVHTree.FromPolygons(p.reshape(-1, 3).tolist(), np.arange(3 * len(p)).reshape(-1, 3).tolist())
                 for p in (self.model.corners[q["triangles"]] for q in self.parts)]  # fmt: skip
        held = {max(range(len(trees)), key=lambda i: len(self.parts[i]["triangles"]))}
        fresh = set(held)
        while fresh:
            fresh = {j for j in range(len(trees)) if j not in held and any(trees[i].overlap(trees[j]) for i in fresh)}
            held |= fresh
        loose = [self.model.corners[self.parts[i]["triangles"]].mean((0, 1)).round(1).tolist() for i in range(len(trees)) if i not in held]
        self.report.near("2 pieces that touch nothing", len(loose), 0, 0)
        if loose:
            self.report.note("where they are, first ten", loose[:10])

    def dashes(self):
        """Gate 3: upward faces whose hidden edge the app could draw through what stands before it (look guide, section 5)."""
        p, found = self.model.corners, {}
        for t in np.flatnonzero((self.normal[:, 2] > 0.02) & (p[:, :, 2].max(1) > 0.05) & np.isin(np.arange(len(p)), list(self.whole))):
            for way, eye in CAB.items():
                for wide, focal in FOCAL.items():
                    worst = self.hidden(edge_spots(p[t], self.normal[t]), self.normal[t], np.array(eye), focal)
                    if worst:
                        found.setdefault((wide, way), []).append((*worst, self.names[t]))
        for wide in FOCAL:
            for way in CAB:
                here = sorted(found.get((wide, way), []), reverse=True)
                here = [w for w in here if not any(all(a <= x <= b for x, (a, b) in zip(w[3], box)) for box in DASHES_LEFT)]
                self.report.near(f"3 faces that would draw dashes from the cab at {wide} degrees, flattening {way.split()[-1]}", len(here), 0, 0)
                for over, angle, behind, spot, name in here[:60]:
                    row = [*(round(float(x), 4) for x in (over, angle, behind)), spot]
                    self.report.note(f"3 dash, {name}: over the limit, angle, how far behind", row)

    def sampled(self):
        """Gate 3 again, as the app draws: four samples to a pixel, whose depths are those of the pixel's middle. It finds upright faces too."""
        for way, eye in CAB.items():
            for wide, focal in FOCAL.items():
                found = {}
                pixel = np.linalg.norm(np.array(eye) - CAB_VIEW["target"]) / focal
                for shift in range(SHIFTS):  # a level edge shows or not by where it lies in its row of pixels
                    aim = np.array(CAB_VIEW["target"], float) + [0, 0.37 * shift * pixel, shift * pixel / SHIFTS]
                    for pair, count in dash_pixels(self.model, self.brightness, np.array(eye), aim, focal).items():
                        found[pair] = max(found.get(pair, 0), count)
                name = f"3 pixels of the longest dash of one paint through another from the cab at {wide} degrees, flattening {way.split()[-1]}"
                self.report.at_most(name, max(found.values(), default=0), SPECK)
                if found:
                    self.report.note(f"3 what shows through what at {wide} degrees, flattening {way.split()[-1]}", found)

    def hidden(self, spots, normal, eye, focal):
        """The worst of a face's edge points behind what hides it, at too small an angle: how far over the limit, angle, how far behind."""
        ways = eye - spots
        distances = np.linalg.norm(ways, axis=1)
        angles = np.arcsin(np.clip(ways @ normal / distances, -1, 1))
        worst = None
        # The limit at the nearest distance that counts is the largest there is: steeper faces need no ray.
        for k in np.flatnonzero((angles > 0) & (angles < distances / (2 * focal * NEAREST))):
            hit = self.probe.hit(eye, -ways[k], distances[k] + 1)
            behind = distances[k] - np.linalg.norm(hit[0] - eye) if hit and hit[2] in self.whole else 0  # a lamp hides next to nothing
            limit = distances[k] / (2 * focal * max(behind, 1e-6))
            if NEAREST < behind < FARTHEST and angles[k] < limit:
                worst = max(worst or (0,), (limit / angles[k], angles[k], behind, spots[k].round(2).tolist()))
        return worst

    def all(self):
        checks = (self.extent, self.roofs, self.parapets, self.ends, self.front, self.steps, self.counts, self.tones, self.glow, self.standing)
        checks += (self.dashes, self.sampled)
        for check in checks:
            check()
        return self.report


def edge_spots(corners, normal, spacing=1.0):
    """Points along a triangle's edges, a little inside it and off its surface."""
    middle, found = corners.mean(0), []
    for a, b in ((corners[i], corners[(i + 1) % 3]) for i in range(3)):
        steps = np.linspace(0, 1, int(np.linalg.norm(b - a) / spacing) + 2)[:, None]
        line = a + steps * (b - a)
        inward = middle - line
        found.append(line + inward * np.minimum(1, 0.002 / np.maximum(np.linalg.norm(inward, axis=1), 1e-9))[:, None] + 0.005 * normal)
    return np.concatenate(found)


SAMPLES = ((-0.125, -0.375), (0.375, -0.125), (-0.375, 0.125), (0.125, 0.375))  # the app's 4x anti-aliasing, in pixels from the middle
SPECK, SEEN = 8, 3.0  # chosen: pixels a dash may have, the edge of one vent at 15 degrees (4 high, 2 wide); L* from which it is counted
SHIFTS = 8  # views from each place, each an eighth of a pixel higher (chosen)
ARCH_HIDES = (-32.0, 12.0)  # the near arch hides from the cab what lies under both, v and height at the tower end (brief)


def dash_pixels(model, brightness, eye, aim, focal):
    """In how many pixels each paint shows through another in a view, by the two materials' names."""
    ahead = normalised(aim - eye)
    right = normalised(np.cross(ahead, (0, 0, 1)))
    frame = np.array([right, np.cross(right, ahead), ahead])
    corners = (model.corners - eye) @ frame.T
    normal = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])
    away = np.einsum("ij,ij->i", normal, corners[:, 0])
    x, y = (focal * corners[:, :, k] / corners[:, :, 2] for k in (0, 1))
    left, low = math.floor(x.min()) - 2, math.floor(y.min()) - 2
    shape = (4, math.ceil(y.max()) - low + 3, math.ceil(x.max()) - left + 3)
    depth, face = np.zeros((2, *shape)), np.full((2, *shape), -1)  # first as it is, then as the app takes it
    for k in np.flatnonzero(away > 0):  # the frame is left-handed, so a face turned to the eye counts up
        a, b = (slice(math.floor(p[k].min()) - 1 - o, math.ceil(p[k].max()) + 2 - o) for p, o in ((x, left), (y, low)))
        px, py = np.meshgrid(np.arange(a.start, a.stop) + left + 0.5, np.arange(b.start, b.stop) + low + 0.5)
        (nx, ny, nz), over = normal[k], away[k]
        near = lambda dx, dy, px=px, py=py, nx=nx, ny=ny, nz=nz, over=over: (nx * (px + dx) / focal + ny * (py + dy) / focal + nz) / over
        middle = near(0, 0)
        for s, (dx, dy) in enumerate(SAMPLES):
            covers = np.ones(px.shape, bool)
            for i in range(3):
                j = (i + 1) % 3
                covers &= (x[k, j] - x[k, i]) * (py + dy - y[k, i]) - (y[k, j] - y[k, i]) * (px + dx - x[k, i]) >= 0
            for way, found in enumerate((near(dx, dy), middle)):
                front = covers & (found > depth[way, s, b, a])
                depth[way, s, b, a][front], face[way, s, b, a][front] = found[front], k
    across, up = np.meshgrid(np.arange(shape[2]) + left + 0.5, np.arange(shape[1]) + low + 0.5)
    ways = (across[..., None] * right + up[..., None] * frame[1]) / focal + ahead
    spots = eye + ways * ((TOWER_U - eye[0]) / ways[..., :1])
    bare = (spots[..., 1] > ARCH_HIDES[0]) | (spots[..., 2] > ARCH_HIDES[1])
    return longest_dashes(model, brightness, bare, *face)


def longest_dashes(model, brightness, bare, true, drawn):
    """The pixels of the longest dash of each paint through another: those whose colour changes by what the app takes for the nearest face."""
    seen = np.abs(brightness[true].mean(0) - brightness[drawn].mean(0)) > SEEN
    seen &= (true >= 0).all(0) & (drawn >= 0).all(0) & bare
    names, places = [m["name"] for m in model.materials], {}
    for v, u in np.argwhere(seen):
        for k, j in {(k, j) for k, j in zip(true[:, v, u], drawn[:, v, u]) if k != j}:
            places.setdefault(f"{names[model.material[j]]} through {names[model.material[k]]}", set()).add((int(v), int(u)))
    return {pair: max(patches(spots)) for pair, spots in places.items()}


def patches(spots):
    """The sizes of the groups of pixels that lie next to each other, or with one between them."""
    left, sizes = set(spots), []
    while left:
        fresh, size = [left.pop()], 0
        while fresh:
            v, u = fresh.pop()
            size += 1
            near = {(v + a, u + b) for a in range(-2, 3) for b in range(-2, 3)} & left
            left -= near
            fresh += near
        sizes.append(size)
    return sizes


def measure_hangar(path, out):
    gates = Gates(path)
    measure.standard(gates.report, gates.model, 15_000, megabytes=1.5, side=512, images=4, materials=9)
    report = gates.all()
    measure.hidden_levels(report, gates.model, ())
    report.write(out)
    return report


def prove(out):
    """Builds each fault of BREAKS and returns the names of those that a gate named beside them let pass."""
    missed = []
    for name, (changes, wanted) in BREAKS.items():
        kept = {key: globals()[key] for key in changes}
        globals().update(changes)
        path = out / "broken.glb"
        write(path)
        globals().update(kept)  # the gates measure with the right numbers
        rows = [row["measure"] for row in Gates(path).all().failed]
        path.unlink(missing_ok=True)
        for gate in wanted:
            failed = [row for row in rows if row.split()[0] == gate]
            print(f"PROVED {'yes' if failed else 'NO'} | {name} | gate {gate} | {len(failed)} rows fail: {'; '.join(failed)}")
            missed += [] if failed else [f"{name} ({gate})"]
    return missed


# ================================================================ stills
def bearing(b):
    return views.turn_of(b, AXIS)


# 26 September 2026 (brief): 10:00, 14:00, the hour of the films, low sun.
MORNING, NOON, FILMED, DUSK = (bearing(122), 33), (bearing(203), 48), (bearing(232), 36.5), (bearing(259), 11)
CLOSE = {"view": 60, "size": (1920, 1080)}
CAB_VIEW = {"eye": (2413.1, -82.9, 64.0), "target": (115, -20, 15), "size": (1920, 1080)}
FAR = {"size": (1600, 500), "target": (0, 0, 16), "silhouette": True, "overcast": True}
JOINT = {"view": 50, "size": (1500, 1000)}


def solved(eye, turn, focal, part, times):
    """The camera of a film frame: turn, pitch and roll are in turn. part is the piece of the picture to draw, in its own pixels, times larger."""
    return views.photo(eye, *turn, focal * times, (1920 * times, 1080 * times), tuple(p * times for p in part))


FILMS = {  # solved on lidar corners at both ends of the hangar (brief)
    "P1": ((644.64, -598.04, 232.54), (119.41, -30.12, -5.18), 1550.1, (170, 60, 860, 310), 3),
    "P2": ((349.64, -778.26, 274.14), (109.22, -27.01, -8.93), 1641.2, (500, 180, 1340, 380), 3),
    "P3": ((-278.30, -865.75, 327.12), (89.83, -25.03, -8.45), 1612.3, (1180, 220, 1920, 420), 3),
    "P4": ((1857.60, 243.39, 5.60), (189.73, -1.614, 1.780), 5445.5, (960, 280, 1380, 375), 4),
}
VIEWS = {
    **{f"01_cab_{wide}": {**CAB_VIEW, "view": wide, "light": MORNING} for wide in (60, 15)},
    "02_tower_end_P4": {**solved(*FILMS["P4"]), "light": MORNING},
    "03_front_P2": {**solved(*FILMS["P2"]), "light": FILMED},
    "04_far_end_P3": {**solved(*FILMS["P3"]), "light": FILMED},
    "05_south_P1": {**solved(*FILMS["P1"]), "light": FILMED},
    # Without a sun, and so without the shadows that the app does not draw: for measuring lines and bands against the films.
    **{f"{name}_flat": {**solved(*FILMS[name]), "overcast": True} for name in FILMS},
    "06_outline_1km": {**FAR, "at": (157, 1000, 10), "view": 20},
    "06_outline_1km_high": {**FAR, "at": (157, 1000, 90), "view": 20},
    "06_outline_3km": {**FAR, "at": (157, 3000, 10), "view": 7},
    "06_outline_3km_high": {**FAR, "at": (157, 3000, 90), "view": 7},
    "07_front": {**CLOSE, "eye": (-20, -210, 12), "target": (-20, -50, 15), "light": NOON},
    "07_front_night": {**CLOSE, "eye": (-20, -210, 12), "target": (-20, -50, 15), "night": True},
    "08_south_corner": {**CLOSE, "eye": (190, -130, 18), "target": (118, -48, 20), "light": MORNING},
    "09_north_east": {**CLOSE, "eye": (60, 330, 12), "target": (0, 51, 18), "light": MORNING},
    "12_plan": {"eye": (0, 0, 400), "yaw": bearing(0), "pitch": -90, "flat": 290, "size": (1600, 1600), "light": MORNING},
    # The joints of the parts, close (chosen).
    "j1_tip_under": {**JOINT, "eye": (134, -66, 14), "target": (116, -48, 25), "light": NOON},
    "j2_tip_above": {**JOINT, "eye": (140, -68, 48), "target": (115, -46, 34), "light": NOON},
    "j3_tower_heads": {**JOINT, "eye": (128, 8, 20), "target": (114, 24, 25), "light": MORNING},
    "j4_leaf_steps": {**JOINT, "eye": (-12, -72, 19), "target": (-30, -50, 24.5), "light": NOON},
    "j5_pier_jamb": {**JOINT, "eye": (40, -72, 8), "target": (26, -49, 4), "light": NOON},
    "j6_bay_far_pier": {**JOINT, "eye": (-90, -78, 10), "target": (-114, -49, 8), "light": NOON},
    "j7_house_back": {**JOINT, "eye": (46, 84, 48), "target": (12, 48, 36), "light": MORNING},
    "j8_house_windows": {**JOINT, "eye": (52, -56, 46), "target": (12, -28, 36), "light": MORNING},
    "j9_plant": {**JOINT, "eye": (22, -78, 50), "target": (6, -41, 35), "light": NOON},
    "j10_north_corner": {**JOINT, "eye": (136, 66, 46), "target": (112, 48, 34), "light": MORNING},
    "j11_wedge": {**JOINT, "eye": (92, -20, 46), "target": (114, 4, 34), "light": NOON},
    "j12_far_tip": {**JOINT, "eye": (-142, -30, 44), "target": (-118, -48, 32), "light": DUSK},
    "k1_beam_lamp": {**JOINT, "eye": (113.5 - 6, -56, 36.5), "target": (102.2, -51.4, 35.4), "view": 30, "light": NOON},
    "k2_tower_lamp": {**JOINT, "eye": (120, 41, 36.8), "target": (115.2, 37.3, 35.4), "view": 30, "light": MORNING},
}


def render(path, out, wanted):
    views.clear_scene()
    views.load(path)
    views.settings()
    land = views.ground()
    for name in VIEWS if "all" in wanted else [v for v in VIEWS if any(v.startswith(w) for w in wanted)]:
        view = dict(VIEWS[name])
        if "at" in view:
            view["eye"] = views.at(*view["at"], AXIS)
        land.hide_render = bool(view.get("silhouette"))  # the outline is judged alone
        views.still(out / f"{name}.png", view, MORNING)


ENTRY = {
    "id": "united-hangar",
    "modelFile": "united-hangar.glb",
    "scale": 1,
    "position": {"lat": LATITUDE, "lon": LONGITUDE, "height": 0, "rotation": AXIS},
    "replaces": ["way/23718611"],
}
VERSION = "1.1.1"  # of the whole airport, once for all buildings that come with it (brief)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--install", action="store_true", help="put the measured GLB and its entry into scenery/KSFO")
    parser.add_argument("--views", default="")
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLB already in --out")
    parser.add_argument("--draft", action="store_true", help="end well though a measure fails, so that a builder sends the files back")
    parser.add_argument("--break", dest="broken", choices=BREAKS, help="build it wrong on purpose, to look at the fault")
    parser.add_argument("--prove", action="store_true", help="build every fault in turn, and see its gates fail")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    out = wanted.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    missed = prove(out) if wanted.prove else []
    path = out / ENTRY["modelFile"]
    if not wanted.no_build:
        if wanted.broken:
            globals().update(BREAKS[wanted.broken][0])
        write(path)
    report = measure_hangar(path, out / "united_hangar_measures.json")
    if wanted.views:
        render(path, out, wanted.views.split(","))
    if wanted.install:
        if report.failed or missed or wanted.broken:
            raise SystemExit("not installed: a measure failed, or this is not the whole model")
        manifest.install(REPO / "scenery" / "KSFO", "KSFO", path, ENTRY, version=VERSION)
    if missed:
        raise SystemExit("gates that let a fault pass: " + ", ".join(missed))
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
