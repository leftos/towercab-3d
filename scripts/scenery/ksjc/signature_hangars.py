"""KSJC Signature hangar row: eight hangars under four roofs, their low offices on the street side, and the executive terminal between them.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    blender --background --factory-startup --python-exit-code 1 --python scripts/scenery/ksjc/signature_hangars.py -- --out .tmp/scenery/ksjc

    --out DIR      where the GLB, signature_hangars_measures.json and any stills go
    --install      also copy the GLB into the mod folder and put its entry in manifest.json
    --views a,b    also render these stills, or "all"
    --draft        do not fail the run when a measure fails
    --no-build     measure and render the GLB already in --out
    --masses       only the big shapes, in one grey, for judging the silhouette
    --break NAME   build it wrong on purpose, to see a check fail: "climb" leaves the row level, "leaves" swaps two door leaves

How it is put together: each roof with the hangars under it is one closed shape, from the roof to the skirt, with the overhang, the
door openings and the stepped leaves in it. Offices, entry blocks and the terminal's wings are terraces: a grid seen from above whose
cells each have a height, so that rims, plant pens and roof units rise out of the roof and no hidden face is left under them. Vents,
curved screens, canopy, blades, beams, posts and lamps are plain closed shapes. The GLB is then read back from disk and measured.

Its three images are drawn here too: the ribs of the walls (relief), and the panes of the terminal's glass (colour and light).

Axes: every shape is made in the survey's own frame: u along the row toward the tower (bearing 139.05), v toward the apron, and h over
the apron in front of that building. "placed" then moves all of it once: the origin to the apron before hangar 3, and everything up
the even climb that the app's apron has. Metres, Z up.

Sources in the comments: "brief" is docs/modelling/briefs/ksjc-signature-hangars.md. L is lidar, M measured on solved photos, F read
off photos, N the NAIP air photos, S settled in the brief without a source, "chosen" a choice made here.
"""

import argparse
import math
import sys
from dataclasses import dataclass
from itertools import pairwise
from pathlib import Path

import numpy as np

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, measure, textures, views
from common.mesh import GROUND_ROWS, Solid, box, chain, extrude, ground_shade, normalised, to_object

# ---------------------------------------------------------------- where it stands (brief)
AXIS = 139.05  # bearing of +X
LATITUDE, LONGITUDE = 37.3622495, -121.9357657
ORIGIN_U, ORIGIN_V = 78.0, -38.0
CLIMB = 0.0027  # metres up for each metre toward the tower
SKIRT = -5.0
LOW_SKIRT = -5.1  # the low buildings' feet lie lower than the hangars', so that no two lie in one plane (chosen)
SUNK = 0.03  # how far a block goes on into the one it meets


# ---------------------------------------------------------------- hangars
@dataclass(frozen=True)
class Kind:
    """The section two or more hangars share: heights over the apron, and v of each upright face."""

    front_edge: float  # height of the roof at the apron
    street_edge: float  # and at the street
    front_wall: float
    street_wall: float
    opening: float  # width of a door opening
    head: float
    leaves: tuple  # v of the leaves' faces, from the jamb to the middle
    band: float  # foot of the pale band
    lamp: float  # middle of the door lamps over the head
    floor: tuple  # height of the floor before a door: from the leaves to the wall, and at its outer edge
    clerestory: tuple | None
    vent: tuple  # across, and height over the roof


# L; the bands M; lamps, floors and clerestory S
SIX = Kind(14.25, 12.65, -45.55, -82.2, 68.5, 8.5, (-46.5, -46.9, -47.3, -47.65), 11.0, 1.25, (0.30, 0.25), (11.3, 12.1), (1.0, 1.5))
SEVEN = Kind(26.05, 23.63, -52.0, -110.05, 91.9, 19.1, (-52.95, -53.45, -54.0, -54.5), 20.1, 0.5, (0.50, 0.45), None, (1.7, 1.6))
EAVE, END_IN, HEAD_RISE = 0.45, 1.0, 0.10  # F, L, brief
VENT_STEPS = (-64.8, -49.5, -26.9, -11.4, 11.4, 26.9, 49.5, 64.8)  # L


def eight_vents(middle):
    return tuple((middle + step, -50.4) for step in VENT_STEPS)


@dataclass(frozen=True)
class Block:
    """The hangars under one roof: the roof's edges, the middles of the door openings, and the places of the vents."""

    u: tuple
    v: tuple
    doors: tuple
    kind: Kind
    vents: tuple

    def top(self, v):
        """Height of the roof, which falls evenly to the street."""
        return self.kind.street_edge + (self.kind.front_edge - self.kind.street_edge) * (v - self.v[0]) / (self.v[1] - self.v[0])


VENTS_7, VENTS_8 = (-278.3, -260.0, -241.7, -223.4, -205.0, -186.8), (377.2, 392.3, 400.0, 409.8, 425.2)  # L, N
SIX_V = (-83.25, -44.45)  # L
BLOCKS = {  # L
    "A": Block((209.45, 440.6), SIX_V, (248.7, 324.7, 401.0), SIX, (*eight_vents(286.7), *((u, -60.0) for u in VENTS_8))),
    "B": Block((9.5, 164.0), SIX_V, (48.75, 124.75), SIX, eight_vents(86.75)),
    "C": Block((-156.15, -1.65), SIX_V, (-116.9, -40.9), SIX, eight_vents(-78.9)),
    "D": Block((-283.95, -181.2), (-110.85, -50.9), (-232.45,), SEVEN, tuple((u, -60.0) for u in VENTS_7)),
}
# N: the line across block A's roof. The brief has it 0.12 m wide in dark_gap: from the cab that is under a pixel and broke into dashes. Wider
# and paler, it takes about as much light from the roof and holds together (chosen).
ROOF_LINE, ROOF_LINE_WIDE, ROOF_LINE_TONE = 363.95, 0.40, 0.80
SHEET, SHEET_TONES = 15.45, (0.985, 1.0, 0.965, 0.99, 0.975)  # S: about so wide, 1.3 L* from the darkest to the lightest
# L: leaves in a door. The line between the two middle ones is 0.08 m wide in dark_gap in the brief; from the cab it broke up beyond hangar 4, so
# it is wider and paler here, as the roof's line is (chosen).
LEAVES, SEAM, SEAM_TONE = 8, 0.16, 0.60
WINDOW_WIDE, WINDOW_H = 3.2, (1.05, 2.35)  # F
CLERESTORY_IN = 1.5  # S
FRONT_TONE, EAVE_TONE, EAVE_FADE = 0.74, 0.80, 1.5  # brief
LEAF_TONE, LEAF_FADE, SOFFIT_TONE = 0.85, 1.0, 0.80  # brief
STEP_TONE = 0.53  # brief: the leaves' own paint, since a black step seen almost edge-on breaks into dashes at 1 km
# Brief: the floor before a door hides the roof that the satellite picture shows there. It ends so far before the wall. Its front face is paler than
# its top, since in shade an upright face gets less light: in one tone it drew black dashes under the floor.
FLOOR_OUT, FLOOR_TONE, FLOOR_FRONT_TONE = 0.35, 0.10, 0.18

# ---------------------------------------------------------------- low buildings on the street side (L)
DECK, RIM_TOP, RIM = 4.4, 4.95, 0.30
LEAN, FALL = 0.35, 0.05  # a rim's inner side leans so far, and a deck behind a rim falls so far to its middle (look guide, brief)
OFFICE_BACK, PEN_TOP = -91.9, 6.95
WINDOW_IN, STREET_WINDOW = 1.5, (1.0, 2.8)  # S


@dataclass(frozen=True)
class Screen:
    """A curved screen over an office's end. way points from its straight end to its curved one."""

    straight: float  # u of the straight end
    curved: float  # u of the curved end at the hangar
    way: int
    bend: float  # v where the curved end begins to swing out
    out: float  # how much farther to the street than the others it stands

    def end(self, v):
        """u of the curved end (brief)."""
        return self.curved + self.way * 6 * (max(self.bend - v, 0) / 6) ** 2


# The brief's table, each height moved by 0.10 m at most so that the arch bends one way only, with two more places where it turns most (chosen).
ARCH = (
    (-92.0, 4.4), (-91.93, 5.1), (-91.8, 5.72), (-91.5, 6.18), (-91.2, 6.6), (-90.8, 7.15), (-90.2, 7.75), (-89.2, 8.5), (-88.2, 9.05), (-87.2, 9.4),
    (-86.2, 9.55), (-82.2, 9.6),
)  # fmt: skip
SCREEN_224, SCREEN_116 = Screen(223.6, 234.0, 1, -86.0, 0.0), Screen(149.6, 139.2, -1, -86.0, 0.0)  # L
SCREEN_8 = Screen(385.0, 403.2, 1, -88.0, 2.0)  # N
# Its underside at the edges, and how much deeper in its middle, so that no level face hides inside the office; and how far it goes into
# the hangar's wall, less than the office does, so that their backs share no plane (chosen).
SCREEN_FOOT, SCREEN_DIP, SCREEN_SUNK = 4.2, 2.2, 0.01

# u, v of the street wall, plant pens (u), v of the pens' street side, screen, rim
OFFICES = (
    ((-141.0, -108.0), OFFICE_BACK, ((-130.2, -119.0),), -87.8, None, True),
    ((-50.0, -17.0), OFFICE_BACK, ((-38.9, -27.4),), -87.8, None, True),
    ((25.0, 57.0), OFFICE_BACK, ((35.3, 46.7),), -87.8, None, True),
    ((116.0, 149.0), OFFICE_BACK, ((135.0, 138.2),), -87.7, SCREEN_116, True),
    ((224.0, 257.0), OFFICE_BACK, ((235.0, 238.2),), -87.7, SCREEN_224, True),
    ((316.0, 349.0), OFFICE_BACK, ((326.8, 338.1),), -87.8, None, True),
    ((385.3, 438.8), -92.0, ((404.0, 410.7), (426.1, 433.8)), -86.3, SCREEN_8, False),  # the pens N
)
ENTRIES = (((-87.0, -71.0), -88.2, 4.4), ((78.7, 94.8), -88.2, 4.4), ((278.7, 294.8), -88.2, 4.4), ((363.2, 374.9), -88.4, 4.5))
OFFICE_7, OFFICE_7_TOP, OFFICE_7_RIM = ((-182.2, -167.9), (-92.2, -45.1)), 4.65, 5.1
PEN_7, PEN_7_TOP = ((-182.2, -177.3), (-82.0, -64.5)), 7.0
SHOP_7 = ((-182.2, -167.6), (-110.0, -100.8), 4.75)
# The frame along hangar 8's office: a beam, bars back to the wall and one closed slab (N places, S sizes). The three tops and the
# three undersides lie 3 cm apart, so that no two share a plane (chosen).
FRAME_END, FRAME_V, FRAME_H = 438.8, (-94.05, -93.75), (4.1, 4.4)
FRAME_BARS, FRAME_BAR_H = (410.2, 414.0, 417.8, 421.7, 432.7, 436.0), (4.15, 4.35)
FRAME_SLAB, FRAME_SLAB_H = (424.5, 430.0), (4.07, 4.37)

# ---------------------------------------------------------------- terminal and entrance canopy (L, S)
WEST_U, WEST_V, WEST_TOP, WEST_RIM = (177.9, 188.3), (-74.3, -39.7), 5.4, (0.5, 6.0)
EAST_U, EAST_V, EAST_TOP, EAST_RIM = (188.3, 202.9), (-79.6, -40.5), 4.85, (0.3, 6.3)
GLASS_H, GLASS_END_U, GLASS_SIDE_V, PANE = (0.5, 3.3), (178.5, 187.7), (-73.0, -41.0), 1.5  # F
DOOR_CANOPY = ((180.2, 184.4), (-39.7, -38.5), (3.05, 3.35))
UNITS = (  # middle, and whether it is turned a quarter
    (190.7, -73.9, True), (191.3, -63.3, False), (191.3, -52.7, False), (190.7, -48.2, True), (197.5, -71.0, False), (197.5, -51.1, False),
    (199.9, -63.4, False), (201.2, -71.0, True), (201.2, -47.8, True),
)  # fmt: skip
UNIT, UNIT_TOP = (3.0, 1.7), 6.4
CANOPY = (
    (-96.9, 9.45), (-95.5, 9.05), (-94.5, 8.6), (-93.5, 8.2), (-92.5, 7.9), (-91.5, 7.55), (-90.5, 7.3), (-89.5, 7.0), (-88.5, 6.8), (-87.5, 6.6),
    (-86.5, 6.4), (-85.5, 6.3), (-84.5, 6.2), (-83.5, 6.15), (-81.5, 6.1), (-79.5, 6.05), (-77.5, 6.2), (-75.5, 6.45), (-73.9, 6.65),
)  # fmt: skip
CLOSED_U, CLOSED_THICK = (177.9, 188.3), 0.35
BLADES, BLADE_U, BLADE_V, BLADE = 20, (164.3, 177.85), (-96.65, -74.8), (0.5, 0.12)
BEAMS, BEAM, BLADE_IN_BEAM = (164.6, 169.2, 173.9), (0.3, 0.35), 0.03
POSTS = (*((u, v) for u in BEAMS for v in (-95.0, -83.5, -75.0)), *((u, v) for u in (178.4, 187.8) for v in (-95.0, -83.5)))
POST = 0.3

# ---------------------------------------------------------------- night (S)
LAMP, LENS = (0.6, 0.3, 0.25), (0.5, 0.2)  # wide, high, deep
LAMP_GLOW, HALL_GLOW, SILL_GLOW = (0.66, 0.70, 0.80), (0.40, 0.34, 0.26), 0.65

# ---------------------------------------------------------------- materials (brief): colour, roughness, reflection
PAINTS = {
    "roof": ("roof_white", "#D9DAD8", 0.90, 1),
    "band": ("band_white", "#D3D4D2", 0.55, 1),
    "end": ("end_pale", "#CFCBC1", 0.60, 1),
    "wall": ("wall_grey", "#9FA3A7", 0.55, 1),
    "plain": ("plain_white", "#D9DAD8", 0.60, 1),
    "silver": ("silver", "#B4B9BC", 0.55, 1),
    "clere": ("clerestory", "#B9C4CC", 0.40, 1),
    "dark": ("dark_gap", "#3A3C3E", 0.90, 1),
    "glass": ("leaf_glass", "#161C20", 0.15, 0.35),  # under 1, or in shade the windows mirror the sky and turn paler than their leaves
    "hall": ("hall_glass", "#1E3034", 0.15, 2.3),
    "lamp": ("door_lamp", "#D9DAD8", 0.40, 1),
}
RIBBED = ("band", "end", "wall")
GLASS_HEAD, BARS, BAR_WIDE, PANES = "#2A3338", "#8F9498", 0.06, 6  # brief
# Pixels, metres, ribs (brief), and the steepest slope of the relief. The brief begins at 0.25 and has it weakened until the ribs swing by 3 L* at
# most from the cab: at 0.25 they swung by up to 9.
IMAGE, RIB_WIDE, RIBS, RIB_SLOPE = 512, 4.8, 16, 0.08
rng = np.random.default_rng(686)

# Level faces hidden within 0.6 m behind an outer face that stay: material, and between which heights.
LEVELS_LEFT = (
    ("plain_white", 6.7, 6.95),  # the last metre of the canopy, which rises by 7 degrees to its own open edge: nothing hides it
    ("roof_white", 5.05, 5.12),  # the ends of two offices' rims, where the tip of a curved screen stands before them
    ("roof_white", 5.37, 5.42),
    ("silver", 5.30, 5.34),  # the beam along hangar 8's office, behind the tip of its screen
    ("roof_white", 11.9, 26.0),  # a hangar's roof under a vent, which runs on outside in the same plane
)


# ================================================================ faces
def rib_place(material, p, facing):
    """The place in the relief: the band's ribs run up, those of the walls run level."""
    if material not in RIBBED:
        return 0.5, 0.5
    along = p[0] if abs(facing[1]) > 0.5 else p[1]
    across, up = along / RIB_WIDE, p[2] / RIB_WIDE
    return (across, up) if material == "band" else (up, -across)


def patch(solid, left, right, material, facing, tone=None, uv=None, bent=None):
    """Fills the space between two lines of points. tone multiplies the darkening at the ground, and is a number or a function of a point."""
    tone = tone if callable(tone) else (lambda p, t=1.0 if tone is None else tone: t)
    shade = lambda p: ground_shade(p[2]) * tone(p)
    uv = uv or (lambda p: rib_place(material, p, facing))
    if len(left) == len(right) == 2:
        corner = [left[0], right[0], right[1], left[1]]
        normals = None if bent is None else [bent[0], bent[1], bent[1], bent[0]]
        solid.face(corner, material, [uv(p) for p in corner], normals, [shade(p) for p in corner], facing)
    else:
        solid.strip(left, right, material, facing, uv, None, shade)


def rising(u, v, heights):
    """The points of an upright line, from below up, each height once."""
    kept = []
    for h in sorted(heights):
        if not kept or h - kept[-1] > 1e-6:
            kept.append(h)
    return [np.array([u, v, h]) for h in kept]


def part(line, low, high):
    """The points of an upright line between two heights."""
    return [p for p in line if low - 1e-6 <= p[2] <= high + 1e-6]


def fades(low_tone, reach, top):
    """A shade that is darkest at a height and gone so far below it."""
    return lambda p: low_tone + (1 - low_tone) * min(max((top - p[2]) / reach, 0), 1)


# ================================================================ hangars
BASE = (SKIRT, *GROUND_ROWS)


class Hangars:
    """The hangars under one roof, as one closed shape."""

    def __init__(self, name, swapped=False):
        block = BLOCKS[name]
        (self.u0, self.u1), (self.v0, self.v1), self.doors, self.kind, self.top = block.u, block.v, block.doors, block.kind, block.top
        self.solid, self.swapped = Solid(f"hangars {name}"), swapped
        self.ends = (self.u0 + END_IN, self.u1 - END_IN)
        half = self.kind.opening / 2
        self.front = [self.ends[0], *(m + way * half for m in self.doors for way in (-1, 1)), self.ends[1]]
        inside = [self.ends[0] + CLERESTORY_IN, self.ends[1] - CLERESTORY_IN] if self.kind.clerestory else []
        self.street = [self.ends[0], *inside, self.ends[1]]
        self.side = self.side_cuts()
        self.leaves = [self.leaf_columns(m) for m in self.doors]
        self.roof(name)
        self.front_wall()
        for columns in self.leaves:
            self.door(columns)
            self.floor(columns)
        self.street_wall()
        for u, way in zip(self.ends, (-1, 1)):
            self.end_wall(u, way)
        self.closed_foot()

    def soffit(self, v):
        return self.top(v) - EAVE

    def over_floor(self):
        """The rows of the ground's darkening that are left over the floor before a door."""
        high = self.kind.floor[0]
        return high, *(h for h in GROUND_ROWS if h > high)

    def side_cuts(self):
        """Where an end wall is cut: at its corners, and where the foot of the eave's shade crosses that of the band."""
        k, slope = self.kind, (self.kind.front_edge - self.kind.street_edge) / (self.v1 - self.v0)
        meet = self.v0 + (k.band + EAVE_FADE + EAVE - k.street_edge) / slope
        return [k.street_wall, *([meet] if k.street_wall < meet < k.front_wall else []), k.front_wall]

    def shade(self, v):
        return fades(EAVE_TONE, EAVE_FADE, self.soffit(v))

    # ------------------------------------------------ roof
    def roof(self, name):
        cuts = [(u, "roof") for u in np.linspace(self.u0, self.u1, round((self.u1 - self.u0) / SHEET) + 1)]
        if name == "A":
            cuts += [(ROOF_LINE - ROOF_LINE_WIDE / 2, "line"), (ROOF_LINE + ROOF_LINE_WIDE / 2, "roof")]
        cuts.sort()
        for k, ((a, material), (b, _)) in enumerate(pairwise(cuts)):
            corner = [(u, v, self.top(v)) for u, v in ((a, self.v0), (b, self.v0), (b, self.v1), (a, self.v1))]
            tone = SHEET_TONES[k % len(SHEET_TONES)] if material == "roof" else ROOF_LINE_TONE
            self.solid.face(corner, "roof", None, None, tone, (0, 0, 1))
        us = [u for u, _ in cuts]
        for v, way in ((self.v0, -1), (self.v1, 1)):
            for a, b in pairwise(us):
                patch(self.solid, *([(u, v, self.soffit(v)), (u, v, self.top(v))] for u in (a, b)), "plain", (0, way, 0))
        for u, way in ((self.u0, -1), (self.u1, 1)):
            patch(self.solid, *([(u, v, self.soffit(v)), (u, v, self.top(v))] for v in (self.v0, self.v1)), "plain", (way, 0, 0))
        outer = [(u, self.v0) for u in us] + [(u, self.v1) for u in us[::-1]]
        k = self.kind
        inner = [(u, k.street_wall) for u in self.street] + [(self.ends[1], v) for v in self.side[1:-1]]
        inner += [(u, k.front_wall) for u in self.front[::-1]] + [(self.ends[0], v) for v in self.side[1:-1]]
        self.solid.flat(outer, lambda x, y: self.soffit(y), "plain", holes=[inner], up=False, shade=lambda p: SOFFIT_TONE)

    # ------------------------------------------------ walls
    def corner(self, u, v):
        """The upright line at a corner or a cut of an end wall."""
        return rising(u, v, (*BASE, self.kind.band, self.soffit(v) - EAVE_FADE, self.soffit(v)))

    def front_wall(self):
        k, v = self.kind, self.kind.front_wall
        top, shade = self.soffit(v), self.shade(v)
        jamb = lambda u: rising(u, v, (*BASE, k.floor[0], k.head, k.band, top - EAVE_FADE, top))
        lines = [self.corner(self.front[0], v), *(jamb(u) for u in self.front[1:-1]), self.corner(self.front[-1], v)]
        for i, (one, two) in enumerate(pairwise(lines)):
            low = SKIRT if i % 2 == 0 else k.head
            patch(self.solid, part(one, low, k.band), part(two, low, k.band), "wall", (0, 1, 0), lambda p: FRONT_TONE * shade(p))
            patch(self.solid, part(one, k.band, top), part(two, k.band, top), "band", (0, 1, 0), shade)

    def street_wall(self):
        k, v = self.kind, self.kind.street_wall
        top, shade, out = self.soffit(v), self.shade(v), (0, -1, 0)
        lines = [self.corner(u, v) for u in self.street]
        if k.clerestory:
            lines[1:3] = [rising(u, v, (*(p[2] for p in self.corner(u, v)), *k.clerestory)) for u in self.street[1:3]]
        for i, (one, two) in enumerate(pairwise(lines)):
            patch(self.solid, part(one, SKIRT, k.band), part(two, SKIRT, k.band), "wall", out, shade)
            glazed = k.clerestory and i == 1
            rows = (k.band, *k.clerestory, top) if glazed else (k.band, top)
            for r, (low, high) in enumerate(pairwise(rows)):
                patch(self.solid, part(one, low, high), part(two, low, high), "clere" if glazed and r == 1 else "band", out, shade)

    def end_wall(self, u, way):
        """Pale toward the tower, grey on the other side."""
        k = self.kind
        shade = lambda p: self.shade(p[1])(p)
        for one, two in pairwise([self.corner(u, v) for v in self.side]):
            patch(self.solid, part(one, SKIRT, k.band), part(two, SKIRT, k.band), "end" if way > 0 else "wall", (way, 0, 0), shade)
            patch(self.solid, part(one, k.band, 99), part(two, k.band, 99), "band", (way, 0, 0), shade)

    # ------------------------------------------------ doors
    def leaf_columns(self, middle):
        """The foot of a closed door seen from above: for each leaf its v and the places along u where it is cut, with what lies between."""
        wide, start, found = self.kind.opening / LEAVES, middle - self.kind.opening / 2, []
        for i in range(LEAVES):
            a, b = start + i * wide, start + (i + 1) * wide
            face = self.kind.leaves[min(i, LEAVES - 1 - i)]
            glass = [((a + b - WINDOW_WIDE) / 2, "window"), ((a + b + WINDOW_WIDE) / 2, "plain")]
            seam_left = [(a, "seam"), (a + SEAM / 2, "plain")] if i == LEAVES // 2 else [(a, "plain")]
            seam_right = [(b - SEAM / 2, "seam")] if i == LEAVES // 2 - 1 else []
            found.append((face, [*seam_left, *glass, *seam_right, (b, None)]))
        if self.swapped:
            (one, columns), (two, others) = found[0], found[2]
            found[0], found[2] = (two, columns), (one, others)
        return found

    def underside(self, v):
        """Height of the head's underside, which rises a little toward the leaves."""
        k = self.kind
        return k.head + HEAD_RISE * (k.front_wall - v) / (k.front_wall - k.leaves[-1])

    def leaf_line(self, u, v):
        return rising(u, v, (*self.over_floor(), *WINDOW_H, self.kind.head - LEAF_FADE, self.underside(v)))

    def door(self, leaves):
        k = self.kind
        shade = fades(LEAF_TONE, LEAF_FADE, k.head)
        for face, columns in leaves:
            for (a, material), (b, _) in pairwise(columns):
                self.leaf(face, a, b, material, shade)
        for (one, _), (two, columns) in pairwise(leaves):
            u = columns[0][0]
            for low, high in zip(pairwise(self.leaf_line(u, one)), pairwise(self.leaf_line(u, two))):
                patch(self.solid, list(low), list(high), "plain", (1 if two < one else -1, 0, 0), STEP_TONE)
        left, right = leaves[0][1][0][0], leaves[-1][1][-1][0]
        for u, face, way in ((left, leaves[0][0], 1), (right, leaves[-1][0], -1)):
            wall = rising(u, k.front_wall, (*self.over_floor(), k.head))
            patch(self.solid, wall, self.leaf_line(u, face), "wall", (way, 0, 0), FRONT_TONE)
        outline = [(left, k.front_wall), (right, k.front_wall), *self.leaf_path(leaves)[::-1]]
        self.solid.flat(outline, lambda x, y: self.underside(y), "dark", up=False)

    def floor(self, leaves):
        """The dark floor before a door, from jamb to jamb: it ends at the leaves, and its front face runs down as the skirt."""
        left, right = leaves[0][1][0][0], leaves[-1][1][-1][0]
        wall, edge, (high, low) = self.kind.front_wall, self.kind.front_wall + FLOOR_OUT, self.kind.floor
        self.solid.flat([(left, wall), (right, wall), *self.leaf_path(leaves)[::-1]], lambda x, y: high, "roof", shade=lambda p: FLOOR_TONE)
        self.solid.face([(left, wall, high), (right, wall, high), (right, edge, low), (left, edge, low)], "roof", None, None, FLOOR_TONE, (0, 0, 1))
        ends = [rising(u, edge, (SKIRT, low)) for u in (left, right)]
        front = lambda p: FLOOR_FRONT_TONE
        self.solid.strip(*ends, "roof", (0, 1, 0), None, None, front)
        for u, end, way in ((left, ends[0], -1), (right, ends[1], 1)):
            self.solid.strip(rising(u, wall, (*(h for h in BASE if h < high), high)), end, "roof", (way, 0, 0), None, None, front)

    def leaf(self, v, a, b, material, shade):
        for low, high in zip(pairwise(self.leaf_line(a, v)), pairwise(self.leaf_line(b, v))):
            glazed = WINDOW_H[0] - 1e-6 <= low[0][2] and low[1][2] <= WINDOW_H[1] + 1e-6
            paint = "glass" if material == "window" and glazed else "plain"
            tone = (lambda p: SEAM_TONE * shade(p)) if material == "seam" else shade
            patch(self.solid, list(low), list(high), paint, (0, 1, 0), tone)

    @staticmethod
    def leaf_path(leaves):
        return [(u, v) for v, columns in leaves for u, _ in columns]

    def closed_foot(self):
        k = self.kind
        ring = [(u, k.street_wall) for u in self.street] + [(self.ends[1], v) for v in self.side[1:]]
        for i in range(len(self.doors) - 1, -1, -1):
            left, right = self.front[2 * i + 1 : 2 * i + 3]
            ring += [(u, k.front_wall + out) for u, out in ((right, 0), (right, FLOOR_OUT), (left, FLOOR_OUT), (left, 0))]
        ring += [(self.ends[0], v) for v in self.side[:0:-1]]
        self.solid.flat(ring, lambda x, y: SKIRT, "wall", up=False, shade=lambda p: ground_shade(SKIRT))


def column(name, u, v, radius, rows, material, sides, tips=(None, None)):
    """A round, smooth column. An end is level, or runs out to a tip at the height given, so that no level face hides in what it enters."""
    solid = Solid(name)
    turn = [np.array([math.cos(a), math.sin(a), 0]) for a in 2 * math.pi * (np.arange(sides) + 0.5) / sides]
    rings = [[np.array([u, v, h]) + radius * n for n in turn] for h in rows]
    for low, high in pairwise(rings):
        for i in range(sides):
            j = (i + 1) % sides
            patch(solid, [low[i], high[i]], [low[j], high[j]], material, turn[i] + turn[j], bent=(turn[i], turn[j]))
    for ring, tip, way in ((rings[0], tips[0], -1), (rings[-1], tips[1], 1)):
        if tip is None:
            solid.face(ring, material, None, None, ground_shade(ring[0][2]), (0, 0, way))
            continue
        for i in range(sides):
            solid.face([ring[i], ring[(i + 1) % sides], (u, v, tip)], material, None, None, 1.0, turn[i] + turn[(i + 1) % sides] + [0, 0, way])
    return solid


def build_vents(name):
    block = BLOCKS[name]
    across, over = block.kind.vent
    for u, v in block.vents:
        top = block.top(v)
        yield column("vents", u, v, across / 2, (top - 0.2, top + over), "silver", 8, tips=(top - 0.8, None))


def build_lamps(name):
    """Three lamps over each door: boxes whose outward side is a lens."""
    doors, kind = BLOCKS[name].doors, BLOCKS[name].kind
    (wide, high, deep), h = LAMP, kind.head + kind.lamp
    for u in (m + way * kind.opening / 2 for m in doors for way in (-1, 0, 1)):
        solid = Solid("lamps")
        frame = lambda a, b, v, u=u: [np.array([u + x * a / 2, v, h + z * b / 2]) for x, z in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        back, front = frame(wide, high, kind.front_wall - SUNK), frame(wide, high, kind.front_wall + deep)
        lens = frame(*LENS, kind.front_wall + deep)
        for i in range(4):
            j = (i + 1) % 4
            solid.face([back[i], back[j], front[j], front[i]], "silver", None, None, 1.0, (front[i] + front[j]) / 2 - (u, front[0][1], h))
            solid.face([front[i], front[j], lens[j], lens[i]], "silver", None, None, 1.0, (0, 1, 0))
        solid.face(back, "silver", None, None, 1.0, (0, -1, 0))
        solid.face(lens, "lamp", None, None, 1.0, (0, 1, 0))
        yield solid


# ================================================================ terraces: offices, entry blocks, the terminal's wings
class Terrace:
    """A block on a grid seen from above, whose cells each have their own top, as one closed shape.

    columns are places along u, or functions of v; rows are places along v. cell(i, j) gives a cell's paint, the paint of the
    upright faces that it stands out with, and a height or a function of u and v. glazed holds the glass in the outer walls: its two
    heights, material, a test (middle of a wall's piece, outward direction) and the place in the texture.
    """

    def __init__(self, name, columns, rows, cell, *, foot=LOW_SKIRT, glazed=None):
        self.solid, self.foot, self.glazed = Solid(name), foot, glazed
        self.at = [[(c(v) if callable(c) else c, v) for v in rows] for c in columns]
        self.ni, self.nj = ni, nj = len(columns) - 1, len(rows) - 1
        self.cells = {(i, j): cell(i, j) for i in range(ni) for j in range(nj)}
        outer = [((i, j), (i + 1, j), (0, way, 0)) for i in range(ni) for j, way in ((0, -1), (nj, 1))]
        outer += [((i, j), (i, j + 1), (way, 0, 0)) for j in range(nj) for i, way in ((0, -1), (ni, 1))]
        self.beside_glass = {k for a, b, out in outer if self.is_glass(a, b, out) for k in (a, b)}
        for key in self.cells:
            self.top(key)
        for a, b, out in outer:
            self.outer_wall(a, b, out)
        for i, j in self.cells:
            if i:
                self.step((i - 1, j), (i, j), ((i, j), (i, j + 1)), (1, 0, 0))
            if j:
                self.step((i, j - 1), (i, j), ((i, j), (i + 1, j)), (0, 1, 0))
        ring = [self.at[i][0] for i in range(ni)] + [self.at[ni][j] for j in range(nj)]
        ring += [self.at[i][nj] for i in range(ni, 0, -1)] + [self.at[0][j] for j in range(nj, 0, -1)]
        self.solid.flat(ring, lambda x, y: foot, "wall", up=False, shade=lambda p: ground_shade(foot))

    def height(self, key, corner):
        """Height of a cell's top at one of the grid's corners."""
        high = self.cells[key][2]
        return high(*self.at[corner[0]][corner[1]]) if callable(high) else high

    def heights(self, corner, low, high):
        """The tops of all cells round a corner, between two heights: every face that ends there takes its points from them."""
        i, j = corner
        around = (self.height(key, corner) for key in ((i - 1, j - 1), (i, j - 1), (i - 1, j), (i, j)) if key in self.cells)
        return [h for h in around if low - 1e-6 <= h <= high + 1e-6]

    def is_glass(self, a, b, out):
        middle = (np.array(self.at[a[0]][a[1]]) + self.at[b[0]][b[1]]) / 2
        return bool(self.glazed) and self.glazed[2](middle, out)

    def top(self, key):
        i, j = key
        corner = [(*self.at[a][b], self.height(key, (a, b))) for a, b in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))]
        # Where a cell is bent, its fold runs from its lowest corner, as the mitre of two leaning sides does.
        low = min(range(4), key=lambda k: corner[k][2])
        turned = corner[low:] + corner[:low]
        bent = abs(corner[0][2] + corner[2][2] - corner[1][2] - corner[3][2]) > 1e-6
        for face in (turned[:3], [turned[0], *turned[2:]]) if bent else (corner,):
            self.solid.face(face, self.cells[key][0], None, None, 1.0, (0, 0, 1))

    def outer_wall(self, a, b, out):
        """The wall under one cell's outer edge, with its glass."""
        key = min(a[0], self.ni - 1), min(a[1], self.nj - 1)
        lines = []
        for k in (a, b):
            panes = self.glazed[0] if k in self.beside_glass else ()
            tops = self.heights(k, self.foot, self.height(key, k))
            lines.append(rising(*self.at[k[0]][k[1]], (self.foot, *GROUND_ROWS, *panes, *tops)))
        glass = self.is_glass(a, b, out)
        for low, high in pairwise((self.foot, *self.glazed[0], 99) if glass else (self.foot, 99)):
            pane = glass and low == self.glazed[0][0]
            paint, uv = (self.glazed[1], lambda p: self.glazed[3](p, out)) if pane else (self.cells[key][1], None)
            patch(self.solid, part(lines[0], low, high), part(lines[1], low, high), paint, out, uv=uv)

    def step(self, one, two, ends, out):
        """The upright face between two cells, which belongs to the higher one. out points from the first to the second."""
        tops = [(self.height(one, k), self.height(two, k)) for k in ends]
        lines = [rising(*self.at[k[0]][k[1]], self.heights(k, min(t), max(t))) for k, t in zip(ends, tops)]
        if max(len(line) for line in lines) < 2:
            return
        higher, facing = (one, out) if sum(a - b for a, b in tops) > 0 else (two, [-x for x in out])
        patch(self.solid, *lines, self.cells[higher][1], facing)


def through(places, heights):
    """A height that changes evenly between the places given."""
    return lambda x: float(np.interp(x, places, heights))


def street_glass(u, v):
    """The band of windows along the street side of an office."""
    test = lambda middle, out: out[1] < 0 and u[0] + WINDOW_IN - 1e-6 < middle[0] < u[1] - WINDOW_IN + 1e-6
    return STREET_WINDOW, "glass", test, lambda p, out: (0.5, 0.5)


def build_office(u, back, pens, pen_back, screen, rimmed):
    """An office behind a hangar: a deck behind a rim, plant pens, and under a curved screen a hollow instead of a roof."""
    wall = SIX.street_wall + SUNK
    fold = pen_back
    if rimmed:
        deck = through((back + RIM, back + RIM + LEAN, fold, wall), (RIM_TOP, DECK, DECK - FALL, DECK))
        rows = [back, back + RIM, back + RIM + LEAN, fold, wall]
    else:
        deck, rows = (lambda v: DECK), [back, fold, wall]
    edges = [w for pen in pens for w in pen]
    if screen is None:
        columns, hollow = [u[0], u[0] + WINDOW_IN, *edges, u[1] - WINDOW_IN, u[1]], 0
        under = None
    else:
        columns, rows, under, hollow = under_screen(u, back, edges, rows, screen, deck)
    along = [c(wall) if callable(c) else c for c in columns]
    turned = along[0] > along[-1]
    if turned:
        columns, along = columns[::-1], along[::-1]

    def cell(i, j):
        k = len(columns) - 2 - i if turned else i
        middle = (along[i] + along[i + 1]) / 2
        if k < hollow:
            return "roof", "wall", under
        if rows[j] >= pen_back - 1e-6 and any(a < middle < b for a, b in pens):
            return "silver", "silver", PEN_TOP
        return "roof", "wall", lambda x, y: deck(y)

    return Terrace("offices", columns, rows, cell, glazed=street_glass(u, back)).solid


def under_screen(u, back, edges, rows, screen, deck):
    """The grid of an office whose one end lies under a curved screen.

    Under the screen the roof falls inward from its edges, so that no level face lies close behind the screen's skin.
    """
    way, low = screen.way, SCREEN_FOOT + 0.05
    near, far = u[::way]
    place = lambda x: way * (x - near)
    lip = lambda v: screen.end(v) + way * 0.01
    foot = lambda v: screen.end(v) - way * 1.0
    # Toward the street the screen's end swings out over the pens' lines: there they step aside.
    aside = lambda edge, k: lambda v: way * max(way * edge, way * lip(v) + 0.2 * (k + 1))
    columns = [near, near + way * WINDOW_IN, foot, lip, *(aside(e, k) for k, e in enumerate(edges[::way])), far - way * WINDOW_IN, far]
    more = [back + WINDOW_IN, *np.arange(math.ceil(back + WINDOW_IN + 0.3), screen.bend + 0.1, 1.0), screen.bend]
    rows = sorted({*(round(float(v), 6) for v in (*rows, *more))})

    def hollow(x, v):
        if v == back and abs(x - near) < 1e-6:
            return DECK + 0.1  # the corner stands up, or the three edges beside it would make a level face
        across = through((0, WINDOW_IN, place(foot(v)), place(lip(v))), (low, low - 1, low - 1, min(deck(v), DECK)))
        return max(across(place(x)), low - (v - back) / 0.6)

    return columns, rows, hollow, 3


def build_office_7():
    """The long office beside hangar 7, with its rim on three sides and a pen against the hangar."""
    (u0, u1), (v0, v1) = OFFICE_7
    u0 -= SUNK
    foot, deck, rim = RIM + LEAN, OFFICE_7_TOP, OFFICE_7_RIM
    across = through((u0, PEN_7[0][1], u1 - foot, u1 - RIM), (deck, deck - FALL, deck, rim))
    ends = through((v0 + RIM, v0 + foot, v1 - foot, v1 - RIM), (rim, deck - FALL, deck - FALL, rim))
    columns = [u0, PEN_7[0][1], u1 - foot, u1 - RIM, u1]
    rows = [v0, v0 + RIM, v0 + foot, v0 + WINDOW_IN, *PEN_7[1], v1 - WINDOW_IN, v1 - foot, v1 - RIM, v1]
    lean = lambda x, y: max(across(x), ends(y))

    def cell(i, j):
        if i == 0 and rows[j] == PEN_7[1][0]:
            return "silver", "silver", PEN_7_TOP
        return "roof", "wall", lean

    test = lambda middle, out: out[0] > 0 and v0 + WINDOW_IN - 1e-6 < middle[1] < v1 - WINDOW_IN + 1e-6
    return Terrace("offices", columns, rows, cell, glazed=(STREET_WINDOW, "glass", test, lambda p, out: (0.5, 0.5))).solid


def plain_block(name, u, v, top):
    return Terrace(name, list(u), list(v), lambda i, j: ("roof", "wall", top)).solid


def build_offices():
    yield from (build_office(*office) for office in OFFICES)
    yield build_office_7()
    for u, back, top in ENTRIES:
        yield plain_block("entry blocks", u, (back, SIX.street_wall + SUNK), top)
    (u0, u1), v, top = SHOP_7
    yield plain_block("entry blocks", (u0 - SUNK, u1), v, top)


def build_screen(screen):
    """A quarter arch over an office's end, as a closed skin with a hollow foot. Its curved end is closed by an upright face."""
    office = next(o for o in OFFICES if o[4] is screen)
    arch = [(v - screen.out, h) for v, h in ARCH[:-1]] + [(SIX.street_wall + SCREEN_SUNK, ARCH[-1][1])]
    if screen.out:
        arch[-2] = (arch[-2][0], ARCH[-1][1])  # level from there to the hangar (brief)
    places, heights = zip(*arch)
    start = office[1] - 0.02 if screen.out else places[0]  # its underside is level up to the office's wall, and dives from there
    rows = sorted({*places, screen.bend, start})
    top = through(places, heights)
    dip = through((start, start + 1.5), (0, SCREEN_DIP))
    foot = through((start, start + 0.8), (SCREEN_FOOT, SCREEN_FOOT - 0.25))
    slope = [(top(b) - top(a)) / (b - a) for a, b in pairwise(rows)]
    bent = [normalised([0, -(slope[max(k - 1, 0)] + slope[min(k, len(slope) - 1)]) / 2, 1]) for k in range(len(rows))]
    turn = [normalised([screen.way, 2 * max(screen.bend - v, 0) / 6, 0]) for v in rows]
    solid, sections = Solid("curved screens"), []
    for v in rows:
        a, b = screen.straight, screen.end(v)
        foot_line = ((b, v, foot(v)), ((a + b) / 2, v, SCREEN_FOOT - dip(v)), (a, v, foot(v)))
        sections.append([np.array(p) for p in ((a, v, top(v)), (b, v, top(v)), *foot_line)])
    for k, (one, two) in enumerate(pairwise(sections)):
        normals = [bent[k], bent[k], bent[k + 1], bent[k + 1]]
        solid.face([one[0], one[1], two[1], two[0]], "silver", None, normals, 1.0, (0, 0, 1))
        patch(solid, [one[2], one[1]], [two[2], two[1]], "wall", turn[k], bent=(turn[k], turn[k + 1]))
        for a, b in ((2, 3), (3, 4)):
            solid.face([one[a], one[b], two[b], two[a]], "silver", None, None, SOFFIT_TONE, (0, 0, -1))
        solid.face([one[4], one[0], two[0], two[4]], "silver", None, None, 1.0, (-screen.way, 0, 0))
    for section, way in ((sections[0], -1), (sections[-1], 1)):
        solid.strip(section[4:1:-1], section[:2], "silver", (0, way, 0))
    return solid


def build_frame():
    """The beam, bars and closed slab along hangar 8's office."""
    wall, inside = OFFICES[-1][1] + SUNK, FRAME_V[1] - 0.05
    # The beam's near end is cut along the screen's curved end, 1 cm clear of it: inside, its top would hide behind the skin.
    near = [(SCREEN_8.end(v) + 0.01, v) for v in FRAME_V]
    yield extrude("frame", [near[0], (FRAME_END, FRAME_V[0]), (FRAME_END, FRAME_V[1]), near[1]], *FRAME_H, "silver")
    yield from (box("frame", (u - 0.1, u + 0.1), (inside, wall), *FRAME_BAR_H, "silver") for u in FRAME_BARS)
    yield box("frame", FRAME_SLAB, (inside, wall), *FRAME_SLAB_H, "silver")


# ================================================================ terminal and entrance canopy
def build_west_wing():
    (u0, u1), (wide, rim), (v0, v1) = WEST_U, WEST_RIM, WEST_V
    middle, foot = (u0 + u1) / 2, wide + LEAN
    roof = through((u0 + wide, u0 + foot, middle, u1 - foot, u1 - wide), (rim, WEST_TOP, WEST_TOP - FALL, WEST_TOP, rim))
    columns = [u0, u0 + wide, GLASS_END_U[0], u0 + foot, middle, u1 - foot, GLASS_END_U[1], u1 - wide, u1]
    counts = [round((b - a) / PANE) / PANES for a, b in (GLASS_END_U, GLASS_SIDE_V)]
    ends = lambda middle, out: out[1] > 0 and GLASS_END_U[0] < middle[0] < GLASS_END_U[1]
    side = lambda middle, out: out[0] < 0 and GLASS_SIDE_V[0] < middle[1] < GLASS_SIDE_V[1]

    def place(p, out):
        (a, b), count, x = (GLASS_END_U, counts[0], p[0]) if out[1] > 0 else (GLASS_SIDE_V, counts[1], p[1])
        return (x - a) / (b - a) * count, 0.02 + 0.96 * (p[2] - GLASS_H[0]) / (GLASS_H[1] - GLASS_H[0])

    glazed = (GLASS_H, "hall", lambda middle, out: ends(middle, out) or side(middle, out), place)
    return Terrace("terminal", columns, [v0, *GLASS_SIDE_V, v1], lambda i, j: ("roof", "wall", lambda x, y: roof(x)), glazed=glazed).solid


def build_east_wing():
    (u0, u1), (v0, v1), (wide, rim) = EAST_U, EAST_V, EAST_RIM
    fold, foot = 194.4, wide + LEAN
    half = lambda turned: np.array(UNIT[::-1] if turned else UNIT) / 2
    units = [(u - half(t)[0], u + half(t)[0], v - half(t)[1], v + half(t)[1]) for u, v, t in UNITS]
    columns = sorted({round(x, 6) for x in (u0 - SUNK, fold, u1 - foot, u1 - wide, u1, *(x for unit in units for x in unit[:2]))})
    rows = sorted({round(y, 6) for y in (v0, v0 + wide, v0 + foot, v1 - foot, v1 - wide, v1, *(y for unit in units for y in unit[2:]))})
    rise = through((wide, foot), (rim - EAST_TOP, 0))
    deck = through((u0, fold, u1 - foot), (EAST_TOP, EAST_TOP - FALL, EAST_TOP))

    def roof(x, y):
        near = rise(min(u1 - x, y - v0, v1 - y))
        return EAST_TOP + near if near > 1e-6 else deck(x)

    def cell(i, j):
        x, y = (columns[i] + columns[i + 1]) / 2, (rows[j] + rows[j + 1]) / 2
        if any(a < x < b and c < y < d for a, b, c, d in units):
            return "silver", "silver", UNIT_TOP
        return "roof", "wall", roof

    return Terrace("terminal", columns, rows, cell, foot=LOW_SKIRT - SUNK).solid


canopy = through(*zip(*CANOPY))


def curved_slab(name, u, over, thick, material, under_tone=1.0):
    """A slab along the canopy's curve, whose top lies so far under the curve."""
    vs = [v for v, _ in CANOPY]
    slope = [(canopy(b) - canopy(a)) / (b - a) for a, b in pairwise(vs)]
    bent = [normalised([0, -(slope[max(k - 1, 0)] + slope[min(k, len(slope) - 1)]) / 2, 1]) for k in range(len(vs))]
    solid = Solid(name)
    rings = [[np.array((x, v, canopy(v) - over - down)) for x, down in ((u[0], thick), (u[1], thick), (u[1], 0), (u[0], 0))] for v in vs]
    for k, (one, two) in enumerate(pairwise(rings)):
        normals = [bent[k], bent[k], bent[k + 1], bent[k + 1]]
        solid.face([one[3], one[2], two[2], two[3]], material, None, normals, 1.0, (0, 0, 1))
        solid.face([one[0], one[1], two[1], two[0]], material, None, [-n for n in normals], under_tone, (0, 0, -1))
        for a, b, way in ((0, 3, -1), (1, 2, 1)):
            solid.face([one[a], two[a], two[b], one[b]], material, None, None, 1.0, (way, 0, 0))
    solid.face(rings[0], material, None, None, 1.0, (0, -1, 0))
    solid.face(rings[-1], material, None, None, 1.0, (0, 1, 0))
    return solid


def build_blades():
    wide, thick = BLADE
    for v in np.linspace(*BLADE_V, BLADES):
        a, b = v - wide / 2, v + wide / 2
        along = normalised([b - a, canopy(b) - canopy(a)])
        up, middle = np.array([-along[1], along[0]]), np.array([v, canopy(v)])
        loop = [middle + s * along * wide / 2 - down * up for s, down in ((-1, thick), (1, thick), (1, 0), (-1, 0))]
        yield chain("canopy blades", [[(u, *p) for p in loop] for u in BLADE_U], "silver")


def build_canopy(masses):
    if masses:
        yield curved_slab("canopy", (BLADE_U[0], CLOSED_U[1]), 0, CLOSED_THICK, "plain")
        return
    yield curved_slab("canopy", CLOSED_U, 0, CLOSED_THICK, "plain", SOFFIT_TONE)
    yield from build_blades()
    sunk = BLADE[1] - BLADE_IN_BEAM
    for u in BEAMS:
        yield curved_slab("canopy beams", (u - BEAM[0] / 2, u + BEAM[0] / 2), sunk, BEAM[1], "silver")
    for u, v in POSTS:
        under = canopy(v) - (sunk + BEAM[1] if u in BEAMS else CLOSED_THICK)
        rows = (LOW_SKIRT, *GROUND_ROWS, under + 0.09)
        yield column("canopy posts", u, v, POST / 2, rows, "silver", 8, tips=(None, under + 0.24))


def build_terminal(masses):
    yield build_west_wing()
    yield build_east_wing()
    u, (v0, v1), h = DOOR_CANOPY
    yield box("terminal", u, (v0 - SUNK, v1), *h, "plain")
    yield from build_canopy(masses)


# ================================================================ images and materials
def draw_ribs():
    """Upright ribs, as relief alone. Their count halves evenly with the image, and each begins at mid-height: shrunk until a rib is two
    texels wide, the relief averages to flat, not to a coarser false wave."""
    place = (np.arange(IMAGE) + 0.5) / IMAGE
    high = RIB_SLOPE * RIB_WIDE / RIBS / (2 * math.pi)
    return textures.normal_map(np.tile(high * np.sin(2 * math.pi * RIBS * place), (IMAGE, 1)), RIB_WIDE, RIB_WIDE)


def draw_panes():
    """Six panes with their bars, from a dark sill to a lighter head: colour, and light at night."""
    up = ((np.arange(IMAGE) + 0.5) / IMAGE)[:, None, None]
    pane = np.arange(IMAGE) * PANES // IMAGE
    sill, head = (textures.to_linear(textures.rgb(c)) for c in (PAINTS["hall"][1], GLASS_HEAD))
    tones = rng.permutation(np.linspace(0.90, 1.12, PANES))[pane][None, :, None]  # 3 L* from the darkest to the lightest
    colour = textures.to_srgb((sill * (1 - up) + head * up) * tones)
    half = BAR_WIDE / 2 * IMAGE / (PANES * PANE)
    bars = np.max([textures.line(IMAGE, IMAGE * k / PANES, half - 0.5, 1.0) for k in range(PANES)], axis=0)
    bars = np.tile(bars, (IMAGE, 1))
    light = np.array(HALL_GLOW) * (SILL_GLOW + (1 - SILL_GLOW) * up) * np.ones((1, IMAGE, 1))
    return textures.blend(colour, textures.rgb(BARS), bars), textures.to_srgb(light * (1 - bars[..., None]))


def make_materials(grey):
    if grey:
        return {key: textures.material(name, PAINTS["wall"][1], 0.9) for key, (name, *_) in PAINTS.items()}
    ribs = textures.image("rib_relief", draw_ribs(), data=True)
    panes, light = draw_panes()
    more = {key: {"normal": ribs} for key in RIBBED}
    more["hall"] = {"base": textures.image("terminal_glass_colour", panes), "glow_image": textures.image("terminal_glass_light", light)}
    more["lamp"] = {"glow": LAMP_GLOW}
    # The terminal glass has its colour in the image alone: a colour beside it would multiply it once more.
    return {
        key: textures.material(name, "#FFFFFF" if key == "hall" else colour, rough, reflection=shine, **more.get(key, {}))
        for key, (name, colour, rough, shine) in PAINTS.items()
    }


# ================================================================ putting it together
def placed(solid, climb):
    """Takes a shape from the survey's frame into the model's: the origin on the apron, and everything up the climb."""
    solid.points = [np.array([u - ORIGIN_U, v - ORIGIN_V, h + climb * (u - ORIGIN_U)]) for u, v, h in solid.points]
    lean = lambda n: normalised(np.array([n[0] - climb * n[2], n[1], n[2]]))
    solid.triangles = [(ids, m, uvs, [lean(n) for n in normals], shades) for ids, m, uvs, normals, shades in solid.triangles]
    return solid


def shapes(masses, broken):
    for name in BLOCKS:
        yield Hangars(name, broken == "leaves" and name == "A").solid
    yield from build_offices()
    yield from build_terminal(masses)
    if masses:
        return
    for name in BLOCKS:
        yield from build_vents(name)
        yield from build_lamps(name)
    yield from (build_screen(screen) for screen in (SCREEN_224, SCREEN_116, SCREEN_8))
    yield from build_frame()


def build(masses, broken):
    solids, counts = [], {}
    for solid in shapes(masses, broken):
        solids.append(placed(solid, 0.0 if broken == "climb" else CLIMB))
        counts[solid.name] = counts.get(solid.name, 0) + len(solid.triangles)
    print("PARTS, triangles", counts)
    return to_object("ksjc signature hangars", solids, make_materials(masses))


# ================================================================ measures: the brief's gates, on the file read back from disk
class Gates:
    """Asks the finished file questions in the survey's own frame."""

    def __init__(self, path):
        self.model = glb.Glb(path)
        self.report, self.probe = measure.Report(), measure.Probe(self.model)
        self.parts = measure.shells(self.model)

    def met(self, start, way):
        """The place a ray meets, in u, v and h, and the material there. Nothing met gives numbers out of reach."""
        u, v, h = start
        hit = self.probe.hit((u - ORIGIN_U, v - ORIGIN_V, h + CLIMB * (u - ORIGIN_U)), way)
        if hit is None:
            return (-999.0, -999.0, -999.0), None
        x, y, z = (float(c) for c in hit[0])
        return (x + ORIGIN_U, y + ORIGIN_V, z - CLIMB * x), hit[1]

    def down(self, u, v):
        at, material = self.met((u, v, 60), (0, 0, -1))
        return at[2], material

    def ahead(self, u, h, start=30.0):
        """What a level ray from the apron meets: v and the material."""
        at, material = self.met((u, start, h), (0, -1, 0))
        return at[1], material

    def is_made_of(self, name, got, wanted):
        self.report.near(f"{name}: {wanted}, found {got}", int(got == wanted), 1, 0)

    def extent(self):
        p = self.model.corners.reshape(-1, 3)
        u, v = p[:, 0] + ORIGIN_U, p[:, 1] + ORIGIN_V
        for name, got, target in (("u", u.min(), -283.95), ("u", u.max(), 440.6), ("v", v.min(), -110.85), ("v", v.max(), -38.5)):
            self.report.near(f"3 extent: {name} to {target}", got, target, 0.10)
        lowest = [self.model.corners[q["triangles"]].reshape(-1, 3) for q in self.parts]
        feet = [low for low in ((c[:, 2] - CLIMB * c[:, 0]).min() for c in lowest) if low < 0]
        self.report.at_most("3 highest foot of a skirt", max(feet), SKIRT + 1e-3)

    def roofs(self):
        for u in (300, 130, -100):
            for v, h in ((-47, 14.14), (-64, 13.44), (-80, 12.79)):
                self.report.near(f"4 roof at u {u}, v {v}", self.down(u, v)[0], h, 0.10)
        for v, h in ((-55, 25.88), (-80, 24.87), (-105, 23.86)):
            self.report.near(f"5 roof of hangar 7 at v {v}", self.down(-232, v)[0], h, 0.10)
        z = [self.down(u, SIX_V[1] - 0.01)[0] + CLIMB * (u - ORIGIN_U) for u in (430, -150)]
        self.report.near("6 climb of the front edge from u -150 to 430", z[0] - z[1], 1.566, 0.03)
        for u, v in ((288, -45.0), (288, -82.7), (440.1, -64)):
            at, material = self.met((u, v, 5), (0, 0, 1))
            self.report.near(f"7 soffit over u {u}, v {v}", at[2], BLOCKS["A"].top(v) - EAVE, 0.10)
            self.is_made_of(f"7 soffit over u {u}, v {v}", material, "plain_white")
        for name, u, v in (
            ("7 past the eave", 288, -44.3),
            ("7 past the end", 440.8, -64),
            *(("8 gap", *at) for at in ((4, -64), (-160, -64), (206, -60))),
        ):
            self.is_made_of(f"{name}, nothing at u {u}, v {v}", self.down(u, v)[1], None)

    def doors(self):
        worst, wrong, windows = {}, 0, 0
        for name, block in BLOCKS.items():
            k = block.kind
            for middle in block.doors:
                for i in range(LEAVES):
                    u = middle + (i - (LEAVES - 1) / 2) * k.opening / LEAVES
                    v, material = self.ahead(u, 5)
                    miss = v - k.leaves[min(i, LEAVES - 1 - i)]
                    worst[name] = max(worst.get(name, 0.0), miss, key=abs)
                    under, over = self.ahead(u, k.head - 0.1), self.ahead(u, k.head + 0.1)
                    wrong += material != "plain_white" or under[1] != "plain_white" or over[1] != "wall_grey" or abs(over[0] - k.front_wall) > 0.02
                    windows += self.ahead(u, 1.7)[1] == "leaf_glass"
        for name, miss in worst.items():
            self.report.near(f"9 leaves of block {name}, farthest from the table", miss, 0, 0.02)
        self.report.near("9 leaves without a head or of a wrong paint", wrong, 0, 0)
        self.report.near("11 leaf windows", windows, 64, 0)

    def floors(self):
        """Rays down before each leaf of every door, just outside the wall and just inside it."""
        for name, block in BLOCKS.items():
            low, high = (0.45, 0.50) if name == "D" else (0.25, 0.30)
            for door, middle in enumerate(block.doors, 1):
                at = [middle + (i - (LEAVES - 1) / 2) * block.kind.opening / LEAVES for i in range(LEAVES)]
                met = [self.met((u, block.kind.front_wall + out, 5), (0, 0, -1)) for u in at for out in (0.25, -0.65)]
                heights = [where[2] for where, _ in met]
                name_it = f"9 floor before door {door} of block {name}"
                self.report.at_least(f"{name_it}, lowest", min(heights), low)
                self.report.at_most(f"{name_it}, highest", max(heights), high + 1e-3)
                self.report.near(f"{name_it}, places not of roof_white", sum(material != "roof_white" for _, material in met), 0, 0)

    def tones(self):
        for u, h, wanted in (
            (287, 5, "wall_grey"), (287, 10.8, "wall_grey"), (287, 11.2, "band_white"), (-232, 19.9, "wall_grey"), (-232, 20.3, "band_white"),
        ):  # fmt: skip
            self.is_made_of(f"10 front at u {u}, h {h}", self.ahead(u, h)[1], wanted)
        for h, wanted in ((5, "end_pale"), (12, "band_white")):
            at, material = self.met((500, -64, h), (-1, 0, 0))
            self.report.near(f"10 end wall at h {h}", at[0], 439.6, 0.10)
            self.is_made_of(f"10 end wall at h {h}", material, wanted)

    def made(self, material):
        """The shapes that hold a material, as points in the model's axes."""
        wanted = self.model.material_named(material)
        return [self.model.corners[q["triangles"]].reshape(-1, 3) for q in self.parts if (self.model.material[q["triangles"]] == wanted).any()]

    def counts(self):
        found = {name: 0 for name in "ABCD"}
        for name, block in BLOCKS.items():
            over = [self.down(u, v)[0] - block.top(v) for u, v in block.vents]
            wanted = block.kind.vent[1]
            self.report.near(f"12 vents of block {name}, height over the roof, farthest", max(over, key=lambda h: abs(h - wanted)), wanted, 0.02)
            found[name] = sum(h > 1 for h in over)
        self.report.near("11 vents where the table has them", sum(found.values()), 35, 0)
        slim = [c for c in self.made("silver") if c[:, 2].min() > 10 and np.ptp(c[:, 0]) < 2 and np.ptp(c[:, 2]) > 2]
        self.report.near("11 vents in all", len(slim), 35, 0)
        lens = self.model.material == self.model.material_named("door_lamp")
        self.report.near("11 lenses", int(lens.sum()) // 2, 24, 0)
        steps = np.arange(-97.2, -74.3, 0.02)
        blade = np.array([self.down(167.0, v)[1] == "silver" for v in steps])
        self.report.near("11 blades", int((np.diff(blade.astype(int)) == 1).sum()), 20, 0)
        self.report.near("11 roof units", sum(abs(self.down(u, v)[0] - UNIT_TOP) < 0.02 for u, v, _ in UNITS), 9, 0)
        pens = [(sum(pen) / 2, office[3] + 0.3, PEN_TOP) for office in OFFICES for pen in office[2]]  # clear of the hangar's roof edge
        pens.append((PEN_7[0][1] - 0.5, sum(PEN_7[1]) / 2, PEN_7_TOP))
        self.report.near("11 pens", sum(self.down(u, v)[1] == "silver" and abs(self.down(u, v)[0] - h) < 0.02 for u, v, h in pens), 9, 0)
        over = [self.down(*at) for at in ((229, -88), (144, -88), (395, -90))]
        self.report.near("11 screens", sum(material == "silver" and h > 8 for h, material in over), 3, 0)

    def low_roofs(self):
        for u, v, h in (
            (40, -90, 4.4), (412, -90, 4.4), (-172, -60, 4.65), (183, -60, 5.4), (195, -58, 4.85), (183, -95.5, 9.05), (183, -79.5, 6.05),
        ):  # fmt: skip
            self.report.near(f"13 low roof at u {u}, v {v}", self.down(u, v)[0], h, 0.10)

    def paint(self):
        materials, model = self.model.materials, self.model
        lit = sorted(m["name"] for m in materials if max(m.get("emissiveFactor", (0, 0, 0))) > 0)
        self.report.near(f"14 materials that give light: {lit}", int(lit == ["door_lamp", "hall_glass"]), 1, 0)
        glow = materials[model.material_named("door_lamp")]["emissiveFactor"]
        self.report.at_most("14 glow of the lamps, farthest channel from the brief", float(np.abs(np.array(glow) - LAMP_GLOW).max()), 0.005)
        look = measure.Look(model)
        hall = self.probe.hit((178.5 + 0.75 * 9.2 / 9 - ORIGIN_U, 60, 3.28 + CLIMB * (183 - ORIGIN_U)), (0, -1, 0))
        self.report.at_most("14 glow of the terminal at its head, farthest channel", float(np.abs(look.glow(hall) - HALL_GLOW).max()), 0.02)
        self.report.near("14 obstruction_light", sum(m["name"] == "obstruction_light" for m in materials), 0, 0)
        reliefs = {model.json["textures"][m["normalTexture"]["index"]]["source"] for m in materials if "normalTexture" in m}
        worst = max(chroma(model.picture(i)) for i in set(range(len(model.images))) - reliefs)
        self.report.at_most("15 highest chroma in an image but the relief", worst, 15)
        for name, _, rough, shine in PAINTS.values():
            made = materials[model.material_named(name)]
            surface = made["pbrMetallicRoughness"]
            specular = made.get("extensions", {}).get("KHR_materials_specular", {})
            strength = specular.get("specularFactor", 1) * specular.get("specularColorFactor", (1, 1, 1))[0]
            right = abs(surface.get("roughnessFactor", 1) - rough) < 1e-3 and abs(strength - shine) < 0.01
            right = right and surface.get("metallicFactor", 1) == 0
            self.report.near(f"{name}: roughness, metallic and reflection as in the brief", int(right), 1, 0)


def chroma(picture):
    """The highest CIELAB chroma in a picture."""
    x = textures.to_linear(picture) @ np.array([[0.4124, 0.2126, 0.0193], [0.3576, 0.7152, 0.1192], [0.1805, 0.0722, 0.9505]]) / (0.9505, 1.0, 1.089)
    f = np.where(x > 0.008856, np.cbrt(x), 7.787 * x + 16 / 116)
    return float(np.hypot(500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])).max())


def measure_row(path, out, masses):
    gates = Gates(path)
    report = gates.report
    measure.standard(report, gates.model, 40_000, megabytes=2, side=512, images=3, materials=11)
    checks = [gates.extent, gates.roofs]
    if not masses:
        report.near("1 images", len(gates.model.images), 3, 0)
        report.near("1 materials", len(gates.model.materials), 11, 0)
        checks += [gates.doors, gates.floors, gates.tones, gates.counts, gates.low_roofs, gates.paint]
        checks.append(lambda: measure.hidden_levels(report, gates.model, LEVELS_LEFT, spacing=1.0))
    for check in checks:
        check()
    report.write(out)
    return report


# ================================================================ stills
def bearing(b):
    return views.turn_of(b, AXIS)


def seen_from(u, v, z):
    """A place of the brief's cameras, which take the shift but not the climb."""
    return u - ORIGIN_U, v - ORIGIN_V, z


def look(eye, target, view=60, size=(1600, 900), light=None, **more):
    return {"eye": seen_from(*eye), "target": seen_from(*target), "view": view, "size": size, "light": light or DAY, **more}


def field(u, distance, height, aside=0.0, view=60, **more):
    """From the airfield on bearing 49, straight at a place of the front."""
    turn = math.radians(bearing(49))
    eye = (u + distance * math.cos(turn) + aside, -45 + distance * math.sin(turn), height)
    return look(eye, (u + aside, -45, 8), view, **more)


def times(name, view):
    """A view by day, with the sun on the fronts, at dusk and at night."""
    lights = {"day": {"light": DAY}, "front": {"light": FRONT_LIT}, "dusk": {"light": DUSK}, "night": {"night": True}}
    return {f"{name}_{time}": {**view, **light} for time, light in lights.items()}


DAY, FRONT_LIT, DUSK = (bearing(200), 50), (bearing(100), 35), (bearing(255), 6)
CAB = (531.3, 48.4, 27.05)
PLAN = {"yaw": bearing(0) - 90, "pitch": -90, "flat": 270, "size": (1600, 900), "light": DAY}
VIEWS = {
    **times("01_cab_60", look(CAB, (250, -50, 8))),
    **times("01_cab_15_near", look(CAB, (400, -46, 8), 15)),
    **times("01_cab_15_far", look(CAB, (-100, -46, 12), 15)),
    **times("02_fronts", look((200, 10, 2), (120, -45, 8))),
    "03_field_1km": field(78, 1000, 10, light=FRONT_LIT),
    "03_field_3km": field(78, 3000, 10, view=20, silhouette=True, overcast=True),
    **times("04_field_5", field(325, 300, 5)),
    **times("04_field_40", field(325, 300, 40)),
    "05_close": look((455, -20, 6), (425, -48, 6), size=(1500, 1000), light=FRONT_LIT),
    **{f"06_plan_{name}": {**PLAN, "eye": seen_from(u, -70, 300), "yaw": 90} for name, u in (("west", -170), ("middle", 80), ("east", 330))},
    "07_hangar_7": look((-120, 20, 3), (-230, -55, 13), light=FRONT_LIT),
    "08_street_air": look((300, -190, 60), (215, -85, 5), size=(1800, 1200)),
    "09_over_row": look((-500, -350, 200), (80, -70, 0), 50, size=(1800, 1000)),
    "10_joint_eave": look((452, -36, 17), (439, -47, 12.5), 45, (1500, 1000), FRONT_LIT),
    "10_joint_steps": look((262, -38, 5), (249, -47, 6), 60, (1500, 1000), FRONT_LIT),
    "10_joint_lamp": look((286, -40, 8), (282.9, -45.5, 9.5), 40, (1500, 1000), FRONT_LIT),
    "10_joint_vents": look((262, -40, 22), (238, -52, 14), 50, (1500, 1000)),
    "10_joint_screen": look((215, -108, 14), (232, -88, 6), 60, (1500, 1000)),
    "10_joint_screen_116": look((158, -108, 14), (141, -88, 6), 60, (1500, 1000)),
    "10_joint_screen_8": look((372, -112, 14), (398, -90, 6), 60, (1500, 1000)),
    "10_joint_frame": look((446, -108, 12), (420, -92, 4), 60, (1500, 1000)),
    "10_joint_canopy": look((150, -112, 14), (176, -86, 6), 60, (1500, 1000)),
    "10_joint_canopy_under": look((160, -106, 2), (178, -84, 6), 70, (1500, 1000)),
    "10_joint_terminal": look((172, -22, 14), (190, -52, 4), 60, (1500, 1000), FRONT_LIT),
    "10_joint_terminal_night": look((172, -22, 14), (190, -52, 4), 60, (1500, 1000), night=True),
    "10_joint_office_7": look((-150, -112, 16), (-176, -76, 4), 65, (1500, 1000)),
}  # fmt: skip


def render(path, out, wanted):
    views.clear_scene()
    views.load(path)
    views.settings()
    land = views.ground()
    # The ground climbs with the row, as the app's apron does, or the far hangar would stand deep in it.
    land.rotation_euler[1] = -math.atan(CLIMB)
    for name in VIEWS if "all" in wanted else [v for v in VIEWS if any(v.startswith(w) for w in wanted)]:
        land.hide_render = bool(VIEWS[name].get("silhouette"))  # the outline is judged alone
        views.still(out / f"{name}.png", VIEWS[name], DAY)


# ================================================================ the mod folder
ENTRY = {
    "id": "signature-hangars",
    "modelFile": "signature-hangars.glb",
    "scale": 1,
    "position": {"lat": LATITUDE, "lon": LONGITUDE, "height": 0, "rotation": AXIS},
    "replaces": [
        "way/564793910", "way/564793911", "way/564793912", "way/564793913", "way/953636595", "way/564793914", "way/564795107",
    ],
}  # fmt: skip


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--install", action="store_true")
    parser.add_argument("--views", default="")
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLB already in --out")
    parser.add_argument("--draft", action="store_true", help="end well though a measure fails, so that a builder sends the files back")
    parser.add_argument("--masses", action="store_true", help="only the big shapes, in one grey")
    parser.add_argument("--break", dest="broken", choices=("climb", "leaves"), help="build it wrong on purpose, to see a check fail")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    out = wanted.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    path = out / "signature-hangars.glb"
    if not wanted.no_build:
        views.clear_scene()
        glb.export([build(wanted.masses, wanted.broken)], path)
        glb.slim(path, [name for key, (name, *_) in PAINTS.items() if key not in (*RIBBED, "hall")])
    report = measure_row(path, out / "signature_hangars_measures.json", wanted.masses)
    if wanted.views:
        render(path, out, wanted.views.split(","))
    if wanted.install:
        if report.failed or wanted.masses or wanted.broken:
            raise SystemExit("not installed: a measure failed, or this is not the whole model")
        manifest.install(REPO / "scenery" / "KSJC", "KSJC", path, ENTRY)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
