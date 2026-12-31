"""KAPC control tower: the broad five-sided shaft that narrows upward, its pale deck and the dark cab that widens upward.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    blender --background --factory-startup --python-exit-code 1 --python scripts/scenery/kapc/tower.py -- --out .tmp/scenery/kapc

    --out DIR      where the GLB, tower_measures.json and any stills go
    --install      also copy the GLB into the mod folder and put its entry in manifest.json
    --views a,b    also render these stills, or "all"
    --draft        do not fail the run when a measure fails
    --no-build     measure and render the GLB already in --out

How it is put together: skirt, shaft, deck, dark wall, glass, black band and roof are one closed shape. Nothing in it
caps it inside, so the controller looks out through the backs of its walls. Windows, corner slots, louvres and joints
are cells cut into its faces, in one plane with them. Beam, canopies, boxes, pipe, bars, ceiling, rails, roof cap and
whips are closed shapes of their own. The GLB is then read back from disk and measured.

Images: shaft_wall alone uses a tile that wraps both ways. cab_glass and shaft_glass read one sheet, whose second image
is the light at night. Every other material is one colour. The darkening at the ground and under the deck, the drawn
joints and the two tones of matt_top are vertex colour.

Axes: metres, Z up, the shaft's axis at ground level is the origin. +X (u) points to compass bearing 22.6, +Y (v) to 292.6.

Sources in the comments: "brief" is docs/modelling/briefs/kapc-tower.md. L is lidar, M a photo with a solved camera,
D measured for the brief, F estimated from a photo, S settled in the brief, "chosen" a choice made here.
"""

import argparse
import math
import sys
from itertools import pairwise
from pathlib import Path
from typing import NamedTuple

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, measure, textures, views
from common.mesh import GROUND_ROWS, Solid, ground_shade, inset, normalised, prism, to_object

# ---------------------------------------------------------------- where it stands
AXIS = 22.6  # bearing of +X, the middle of the north-east side (L)
LATITUDE, LONGITUDE = 38.2076478, -122.2791363  # shaft axis at ground (L)
EYE = 16.5  # over the ground: 1.52 m over a floor at about 15.0 (D)
# height is over the app's field elevation of 10.67 m and serves until the app knows the ground under the model (brief)
CAMERA = {"lat": LATITUDE, "lon": LONGITUDE, "height": 12.3, "heightAboveGround": EYE, "heading": 328.6}
REPLACES, REMOVES = ["way/1333554299"], ["way/470726190", "way/470726191"]  # brief: the last two are hangars that are gone

# ---------------------------------------------------------------- levels: height and a, the distance from the axis to the middle of a side
SKIRT = -3.0  # look guide, section 8
GROUND_A, TAPER = 6.20, 0.10  # at the ground, and how much less for each metre of height (L)
WALL_TOP, EDGE_FOOT, EDGE = (13.42, 4.858), (13.42, 4.95), (13.70, 4.95)  # L; D; L
WALL_FOOT, FOLD, SILL = (13.70, 3.17), (15.02, 3.21), (15.80, 3.42)  # D
HEAD, RIM, RIM_IN = (17.75, 3.94), (19.00, 4.27), (19.00, 4.12)  # D; L; L, S
# At a 3.65 the roof's outer line would lie 0.51 m behind the band's own face, which leans, and the look guide asks for 0.6.
ROOF, ROOF_AT_CAP, PIT = (18.60, 3.56), (18.52, 1.77), (18.36, 0.90)  # L; L, just inside the cap; brief, and falling steeply at first
CUT = 0.28  # each corner of shaft and deck is cut off so far from its tip along both sides (D)
SLOT_WIDE, SLOT_TOP = 0.35, 13.30  # M; D
SLOT_CROSSINGS = ((3.85, 4.20), (6.70, 7.10), (9.50, 9.90))  # foot and head of the panels that break each corner slot (D, photo of about 1965)
CROSSING_TONE = 0.60  # of the wall's colour (D, film of June 2026)
CEILING = ((18.18, 0.0), (18.12, 2.2), (18.05, 3.35), (18.30, 3.35))  # S: middle, fold and edge of its underside, and its top
CAP = ((18.46, 1.80), (18.92, 1.80), (18.95, 1.70), (19.03, 1.00), (19.20, 0.0))  # L; its foot in the roof is chosen
CAP_HOLLOW = 18.80  # the middle of the cap's own underside, which rises steeply so that no level face hides behind its side (chosen)

# ---------------------------------------------------------------- cells in the walls: left, right, foot, head
WINDOWS = {
    0: ((-0.45, -0.10, 4.30, 5.35), (0.35, 0.70, 4.30, 5.35)),  # D
    1: ((-2.60, -1.95, 10.80, 11.80),),  # D
    4: ((1.95, 2.35, 4.45, 5.15), (2.50, 2.90, 4.45, 5.15), (-3.15, -2.40, 7.55, 8.35)),  # D
}
SLOTS = {  # side: foot, head, middles of the dark slots, middles of the half-tone ones (D, films of April and June 2026)
    0: (0.50, 1.75, (-3.46, -2.24, -1.02), (0.20, 1.42, 2.64, 3.78)),
    1: (0.50, 2.45, (3.46,), (-3.40, -2.30, 1.05, 2.15)),
    4: (0.50, 1.45, (), (0.00, 1.02)),
}
SLOT, SLOT_DIM = 0.55, 0.55  # how wide (D); part of the wall's colour: a slot with its blind down (D)
LINTEL = (4, 2.05, 3.40, 1.35, 1.75)  # side, left, right, foot, head; in the half tone too (D)
ENTRANCE, ENTRANCE_TOP, ENTRANCE_BARS, ENTRANCE_SIDE = 1.61, 2.80, (-0.95, 0.0, 0.95), 3  # half its width; D in the photo of about 1965
LOUVRES, LOUVRE_HALF, LOUVRE_LINE, LOUVRE_COUNT = (3.05, 3.75), 3.6, 0.07, 5  # the same photo
JOINT, JOINT_WIDE, LEVEL_JOINT = 0.92, 0.03, 2.98  # look guide, section 6; D
UPRIGHT_JOINT, UPRIGHT_SIDE = (0.20, 5.60, 13.30), 0  # s, foot, head (D)

# ---------------------------------------------------------------- what stands out from the walls
INTO = 0.03  # how far a hidden back goes on inside the wall (brief)
BEAM, BEAM_OUT = (3.85, 4.20), 0.15  # D; L
CANOPIES = {0: (-1.15, 2.20), 1: (-1.80, 0.80), 4: (1.75, 3.70)}  # L
CANOPY_DARK = (1,)  # sides whose canopy has a dark front and dark ends, and no dark band under it (D, film of April 2026)
CANOPY, CANOPY_OUT, CANOPY_FALL, CANOPY_GAP = (3.02, 3.60), 0.75, 0.05, 2.35  # at the wall, D and L; L; brief; foot of the dark band under it, D
WALL_BOX = (0, -3.35, -2.45, 4.26, 4.75, 0.60)  # the air conditioner: side, left, right, foot, head, how far out (L, S)
LAMP_AT, LAMP_WIDE, LAMP = {1: -0.10, 3: -0.10, 2: 0.70}, 0.60, (4.62, 4.87, 0.30)  # side: left end; foot, head, how far out (L)
LEDGES = {3: (-3.40, 2.70, 2.82, 3.00, 0.35), 2: (-2.70, 2.10, 2.47, 2.65, 0.20)}  # side: left, right, foot, head, how far out (L; feet S)
PIPE, PIPE_SIDE, PIPE_TOP, PIPE_S, PIPE_FOOT = 0.12, 4, 11.40, (-1.47, -1.77), -2.96  # D: thick, side, top, s at the ground and at the top

# ---------------------------------------------------------------- deck
RAIL_A, RAIL, RAIL_TOPS = 4.88, 0.05, (14.90, 14.325)  # L, D
POSTS, POST_IN = (-2.30, 0.0, 2.30), 0.02  # D; behind the rail's line, so that no two of their faces share a plane (chosen)
DECK_BOX = (1, -0.25, 0.65, 3.50, 4.20, 14.72)  # side, left, right, from a, to a, top (L)
BOX_PIT = 0.4  # how deep the deck is open under it: steep, but not to be seen under the deck from inside (chosen)

# ---------------------------------------------------------------- window bars
BAR_DEEP, MIDDLE_BAR, CORNER_BAR = 0.10, 0.16, 0.10  # S; D; S
BAR_PROUD, CORNER_PROUD = 0.03, 0.01  # brief
UNDER_A, UNDER_TOP, UNDER_FOOT = 3.09, 15.93, 13.65  # brief; its head over the glass's foot as the eye sees it (chosen); 0.05 m under the deck's top
OVER_START, OVER_BEHIND, OVER_PAST, OVER_INTO = 0.12, 0.15, 0.07, 0.06  # under the glass head, behind the glass, past the ceiling's edge, into it
BAR_NARROWS = 0.04  # the hidden pieces are narrower at the back, so that their sides share no plane with the bar on the glass (chosen)

# ---------------------------------------------------------------- roof
WHIP, WHIP_DEEP = 0.06, 0.10  # brief
WHIPS = (  # u, v, tip, whether its middle third is red (brief)
    (1.45, 3.50, 22.6, True), (-2.62, 1.76, 22.7, True), (1.05, 0.00, 21.8, True), (-1.60, -0.80, 22.2, True), (-2.67, -2.15, 21.9, True),
    (3.17, -0.20, 21.5, True), (-1.15, -3.75, 21.5, True), (1.10, 3.05, 20.4, False), (3.45, 2.23, 20.1, False),
)  # fmt: skip

# ---------------------------------------------------------------- colours (brief, "Materials"), roughness, reflection
PAINTS = {
    "wall": ("shaft_wall", "#CFC8BC", 0.85, 1),
    "cab": ("cab_dark", "#676460", 0.75, 1),  # brief; #6A6763 drew up to L* 33.7 in the app's sun, over the limit of 33
    "glass": ("cab_glass", "#14191C", 0.10, 2),  # at the foot; GLASS_HEAD at the head
    "pane": ("shaft_glass", "#2B3138", 0.20, 1),
    "dark": ("dark_gap", "#3A3C3E", 0.90, 1),
    "matt": ("matt_top", "#EBEBE8", 0.90, 1),
    "rail": ("rail_grey", "#B9BDBF", 0.85, 1),
    "box": ("deck_box", "#676460", 0.85, 1),  # D, film of April 2026: as dark as the wall behind it
    "white": ("whip_white", "#D3D4D2", 0.70, 1),
    "red": ("whip_red", "#B5645E", 0.70, 1),
}
GLASS_HEAD, PANE_BARS, DECK_PAINT = "#2A3338", "#C3C5C6", "#C9C8C3"  # brief
DECK_TONE = textures.to_linear(textures.rgb(DECK_PAINT)) / textures.to_linear(textures.rgb(PAINTS["matt"][1]))
CAB_LIGHT, ENTRANCE_LIGHT, ENTRANCE_FALL = ((0.044, 0.041, 0.038), (0.030, 0.028, 0.026)), (0.40, 0.336, 0.256), 0.65  # brief, linear
UNDER_DECK, UNDER_DECK_ROWS = 0.85, 0.60  # of the wall's colour right under the deck's edge, and over how many metres it fades (brief)
# The app casts no shadow of the beam on the wall, and it could not be told from it. So the wall darkens softly under and over it (chosen).
BESIDE_BEAM = ((3.45, 1.0), (3.85, 0.80), (4.20, 0.90), (4.50, 1.0))  # height, part of the wall's colour
# The two ledges have the same, as far under and over them; past their ends it fades out sideways over so many metres (chosen).
LEDGE_FADE = 0.30
ROOF_EDGE_SHADE = 0.85  # of the roof's white on the edge's inner side, which leans into the sun and drew L* 83, over the limit of 80 (chosen)
UNDERSIDE = 0.70  # shade of a face that looks down (look guide, section 6)

# ---------------------------------------------------------------- images
TILE, TILE_SIDE = 1024, 8.0  # pixels, metres (brief)
MOTTLE, STREAK = 0.016, 0.055  # parts of the wall's light: 1 L* from least to most, and at most 2 L* (brief)
SHEET, GUTTER = 1024, 12  # pixels
# left, foot, width, height
SPOTS = {"ramp": (16, 16, 64, 400), "window": (112, 16, 160, 200), "slot": (304, 16, 96, 200), "entrance": (432, 16, 412, 358)}
WINDOW_FRAME, ENTRANCE_BAR = 0.03, 0.07  # metres (chosen)

rng = np.random.default_rng(694)


# ================================================================ helpers
TURN, CORNER = math.tan(math.radians(36)), 1 / math.cos(math.radians(36))  # half a side, and the way to a corner, in parts of a


def facing(k):
    """The way side k looks (sides count anticlockwise from bearing 22.6), and the way to the right along it, seen from outside."""
    turn = math.radians(72 * k)
    return np.array([math.cos(turn), math.sin(turn), 0]), np.array([-math.sin(turn), math.cos(turn), 0])


def corner_way(k):
    """The way to corner k, the left end of side k."""
    turn = math.radians(72 * k - 36)
    return np.array([math.cos(turn), math.sin(turn), 0])


def on_side(k, a, s, z):
    """A point a out from the axis on side k, s to the right of its middle seen from outside."""
    out, right = facing(k)
    return out * a + right * s + [0, 0, z]


def across(k, level, count):
    """So many points along one side of a sharp-cornered level, evenly from its left corner to its right one."""
    z, a = level
    return [on_side(k, a, s, z) for s in np.linspace(-1, 1, count) * a * TURN]


def five(level):
    """The five corners of a level, anticlockwise from above. Corner k is the left end of side k."""
    return [across(k, level, 2)[0] for k in range(5)]


def cut_side(k, level):
    """The two ends of side k on a level whose corners are cut."""
    z, a = level
    return [on_side(k, a, part * (a * TURN - CUT), z) for part in (-1, 1)]


def ten(level):
    """The ten corners of a level whose corners are cut, anticlockwise from above."""
    return [p for k in range(5) for p in cut_side(k, level)]


def between(low, high, z):
    """The level at height z on the straight line between two others."""
    return z, float(np.interp(z, (low[0], high[0]), (low[1], high[1])))


def wall_a(z):
    return GROUND_A - TAPER * max(z, 0)


def a_of(place):
    """The a of the five-sided ring that runs through a place."""
    return max(float(facing(k)[0][:2] @ np.asarray(place, float)[:2]) for k in range(5))


def around(solid, low, high, material, shade=1.0):
    """The band between two loops of the same number of points, both anticlockwise from above."""
    for i in range(len(low)):
        j = (i + 1) % len(low)
        solid.face([low[i], low[j], high[j], high[i]], material, shade=[shade] * 4)


def fan(solid, ring, middle, material, shade=1.0):
    """Triangles from a loop, anticlockwise as seen from outside, to a point in its middle."""
    for p, q in zip(ring, ring[1:] + ring[:1]):
        solid.face([p, q, np.asarray(middle, float)], material, shade=[shade] * 3)


def lift(outline, z):
    return [np.array([p[0], p[1], z], float) for p in outline]


def hoop(name, rings, material):
    """A closed ring: the loops run round its section, up its outer side and down its inner one."""
    solid = Solid(name)
    for low, high in pairwise([*rings, rings[0]]):
        around(solid, low, high, material)
    return solid


def stick(name, place, way, thick, foot, head, material):
    """An upright square bar that looks along way. foot and head are heights at its outer and at its inner face."""
    return prism(name, *(square(place, way, thick, *heights) for heights in (foot, head)), material)


def square(place, way, thick, outer, inner):
    """The section of an upright square bar that looks along way, anticlockwise from above, with its height at its outer and inner face."""
    way = normalised([way[0], way[1], 0])
    out, side = way * thick / 2, np.array([-way[1], way[0], 0]) * thick / 2
    spot = np.array([place[0], place[1], 0.0])
    corners = [spot + out - side, spot + out + side, spot - out + side, spot - out - side]
    return [p + [0, 0, z] for p, z in zip(corners, (outer, outer, inner, inner))]


def in_tile(k, s, z):
    """A place of the wall in its tile. Each side starts somewhere else in it."""
    return (s + 3.1 * k + 0.7) / TILE_SIDE, z / TILE_SIDE


def in_spot(name, across_part, up_part):
    """A place in one of the sheet's pictures, in parts of its width and height."""
    left, foot, wide, high = SPOTS[name]
    return (left + across_part * wide) / SHEET, (foot + up_part * high) / SHEET


# ================================================================ shaft
class Cell(NamedTuple):
    """A flush part of a wall. picture is its place on the sheet; tone multiplies the wall's own colour."""

    left: float
    right: float
    foot: float
    head: float
    material: str
    picture: str = ""
    tone: float = 1.0

    def holds(self, s, z):
        return self.left < s < self.right and self.foot < z < self.head

    def drawn(self, s, z):
        """A place's spot in the cell's picture. The entrance runs on down into the skirt in the tone of its foot."""
        foot = max(self.foot, 0)
        return in_spot(self.picture, (s - self.left) / (self.right - self.left), max(0, (z - foot) / (self.head - foot)))


# where the wall's darkening changes, from its foot to its top
SHADE_ROWS = (SKIRT, *GROUND_ROWS, *(z for z, _ in BESIDE_BEAM), WALL_TOP[0] - UNDER_DECK_ROWS, WALL_TOP[0])
JOINT_ROWS = (LEVEL_JOINT - JOINT_WIDE / 2, LEVEL_JOINT + JOINT_WIDE / 2)
# every height where a point lies on the edge of a side
EDGE_ROWS = sorted({*SHADE_ROWS, *JOINT_ROWS, *(z for ends in SLOT_CROSSINGS for z in ends), SLOT_TOP})


def wall_shade(z):
    """The darkening at the ground and right under the deck's edge."""
    under = max(0, 1 - (WALL_TOP[0] - z) / UNDER_DECK_ROWS)
    return ground_shade(z) * (1 - (1 - UNDER_DECK) * under)


def openings_of(k):
    """The ground floor's openings on side k: dark slots, and in a darker tone of the wall those with a blind down and the lintel."""
    foot, head, dark, dim = SLOTS.get(k, (0, 0, (), ()))
    made = [Cell(s - SLOT / 2, s + SLOT / 2, foot, head, "pane", "slot") for s in dark]
    made += [Cell(s - SLOT / 2, s + SLOT / 2, foot, head, "wall", tone=SLOT_DIM) for s in dim]
    if k == LINTEL[0]:
        made.append(Cell(*LINTEL[1:], "wall", tone=SLOT_DIM))
    return made


def cells_of(k):
    """What is cut into side k. Where two overlap, the first one counts."""
    made = [Cell(*place, "pane", "window") for place in WINDOWS.get(k, ())]
    if k in CANOPIES and k not in CANOPY_DARK:
        made.append(Cell(*CANOPIES[k], CANOPY_GAP, CANOPY[0], "dark"))
    made += openings_of(k)
    if k == ENTRANCE_SIDE:
        made.append(Cell(-ENTRANCE, ENTRANCE, SKIRT, ENTRANCE_TOP, "pane", "entrance"))
        step = (LOUVRES[1] - LOUVRES[0] - LOUVRE_LINE) / (LOUVRE_COUNT - 1)
        feet = [LOUVRES[0] + n * step for n in range(LOUVRE_COUNT)]
        made += [Cell(-LOUVRE_HALF, LOUVRE_HALF, z, z + LOUVRE_LINE, "dark") for z in feet]
    if k == UPRIGHT_SIDE:
        s, foot, head = UPRIGHT_JOINT
        made.append(Cell(s - JOINT_WIDE / 2, s + JOINT_WIDE / 2, foot, head, "wall", tone=JOINT))
    half = GROUND_A * TURN
    return [*made, Cell(-half, half, *JOINT_ROWS, "wall", tone=JOINT)]


def beside_ledge(k):
    """Where the soft shadow of side k's ledge changes: places along the side, and heights with the part of the wall's colour there."""
    left, right, foot, head, _ = LEDGES[k]
    (low, _), (under, dark), (over, pale), (high, _) = BESIDE_BEAM
    along = (left - LEDGE_FADE, left, right, right + LEDGE_FADE)
    return along, ((foot - (under - low), 1.0), (foot, dark), (head, pale), (head + (high - over), 1.0))


def side_shade(k, s, z):
    """The darkening of a place on side k: at the ground, under the deck, and beside the beam and a ledge."""
    shade = wall_shade(z) * float(np.interp(z, *zip(*BESIDE_BEAM)))
    if k in LEDGES:
        along, rows = beside_ledge(k)
        shade *= 1 - (1 - np.interp(z, *zip(*rows))) * np.interp(s, along, (0, 1, 1, 0))
    return float(shade)


def side_faces(k, cells):
    """One side of the shaft as triangles in s and z, cut along the rows where its shade changes and round every cell."""
    end = lambda z: wall_a(z) * TURN - CUT
    ring = [(end(z), z) for z in EDGE_ROWS] + [(-end(z), z) for z in reversed(EDGE_ROWS)]
    points, edges = list(ring), [(n, (n + 1) % len(ring)) for n in range(len(ring))]
    edges += [(EDGE_ROWS.index(z), len(ring) - 1 - EDGE_ROWS.index(z)) for z in SHADE_ROWS[1:-1]]
    for cell in cells[:-1]:
        start = len(points)
        points += [(cell.left, cell.foot), (cell.right, cell.foot), (cell.right, cell.head), (cell.left, cell.head)]
        edges += [(start + n, start + (n + 1) % 4) for n in range(4)]
    edges += [(EDGE_ROWS.index(z), len(ring) - 1 - EDGE_ROWS.index(z)) for z in JOINT_ROWS]
    if k in LEDGES:
        along, heights = beside_ledge(k)[0], [z for z, _ in beside_ledge(k)[1]]
        lines = [((along[0], z), (along[-1], z)) for z in heights] + [((s, heights[0]), (s, heights[-1])) for s in along]
        edges += [(len(points) + 2 * n, len(points) + 2 * n + 1) for n in range(len(lines))]
        points += [p for line in lines for p in line]
    found, _, faces, *_ = delaunay_2d_cdt([Vector(p) for p in points], edges, [], 0, 1e-6)
    on_edge = lambda p, side: abs(side * p[0] - end(p[1])) < 1e-4
    for face in faces:
        corners = [found[n] for n in face]
        if not any(all(on_edge(p, side) for p in corners) for side in (-1, 1)):  # a sliver between points of one straight edge
            yield [(float(p[0]), float(p[1])) for p in corners]


def wall_side(solid, k):
    """One wide side of the shaft with all its cells."""
    cells, out = cells_of(k), facing(k)[0]
    for face in side_faces(k, cells):
        middle = np.mean(face, axis=0)
        cell = next((c for c in cells if c.holds(*middle)), None)
        corners = [on_side(k, wall_a(z), s, z) for s, z in face]
        if cell and cell.picture:
            solid.face(corners, cell.material, [cell.drawn(*p) for p in face], facing=out)
        elif cell and cell.material == "dark":
            solid.face(corners, "dark", facing=out)
        else:
            tone = cell.tone if cell else 1.0
            shades = [tone * side_shade(k, s, z) for s, z in face]
            solid.face(corners, "wall", [in_tile(k, *p) for p in face], None, shades, out)


def corner_row(k, z):
    """Four points across the narrow side at corner k: its two ends, and between them those of its slot."""
    left, right = cut_side((k - 1) % 5, (z, wall_a(z)))[1], cut_side(k, (z, wall_a(z)))[0]
    edge = (1 - SLOT_WIDE / math.dist(left, right)) / 2
    return [left + (right - left) * part for part in (0, edge, 1 - edge, 1)]


def cut_corner(solid, k):
    """The narrow side at corner k with its dark slot and the panels that cross it."""
    wide = 2 * CUT * math.sin(math.radians(54))
    for low, high in pairwise(EDGE_ROWS):
        rows = [corner_row(k, z) for z in (low, high)]
        if high == EDGE_ROWS[-1]:  # over the slot: the deck's edge above has no points but the two ends
            tile, shade = lambda p: in_tile(k + 0.5, 0, p[2]), lambda p: wall_shade(p[2])
            solid.strip([rows[1][0], rows[1][3]], rows[0], "wall", corner_way(k), tile, None, shade)
            continue
        crossed = any(foot <= low and high <= head for foot, head in SLOT_CROSSINGS)
        for n in range(3):
            corners = [rows[0][n], rows[0][n + 1], rows[1][n + 1], rows[1][n]]
            if n == 1 and high <= SLOT_TOP and not crossed:
                solid.face(corners, "dark")
                continue
            places = [in_tile(k + 0.5, wide * part, z) for part, z in ((n / 3, low), ((n + 1) / 3, low), ((n + 1) / 3, high), (n / 3, high))]
            tone = CROSSING_TONE if n == 1 and crossed else 1.0
            solid.face(corners, "wall", places, None, [tone * wall_shade(z) for z in (low, low, high, high)])


def build_shell():
    """Skirt, shaft, deck, dark wall, glass, black band and roof: one closed shape, with nothing across it inside."""
    solid = Solid("tower")
    foot = []
    for k in range(5):
        wall_side(solid, k)
        cut_corner(solid, k)
        deck_side(solid, k)
        cab_side(solid, k)
        foot += corner_row(k, SKIRT)
        if k == ENTRANCE_SIDE:
            foot += [on_side(k, GROUND_A, s, SKIRT) for s in (-ENTRANCE, ENTRANCE)]
    fan(solid, foot[::-1], (0, 0, SKIRT), "wall", ground_shade(SKIRT))
    return solid


def deck_side(solid, k):
    """The deck's edge and its top on side k and at the cut corner on its left."""
    left, right = across(k, WALL_FOOT, 2)
    corner = lambda level: [cut_side((k - 1) % 5, level)[1], cut_side(k, level)[0]]
    for ends, inner in ((lambda level: cut_side(k, level), [left, right]), (corner, [left])):
        wall, foot, top = ends(WALL_TOP), ends(EDGE_FOOT), ends(EDGE)
        solid.face([*foot, *wall[::-1]], "wall", shade=UNDERSIDE, facing=(0, 0, -1))
        length = math.dist(*foot)
        places = [in_tile(k, s, z) for s, z in ((0, EDGE_FOOT[0]), (length, EDGE_FOOT[0]), (length, EDGE[0]), (0, EDGE[0]))]
        solid.face([*foot, *top[::-1]], "wall", places)
        box = under_box() if k == DECK_BOX[0] and len(inner) == 2 else []
        solid.flat([*top, *inner[::-1]], lambda x, y: EDGE[0], "matt", [box] if box else (), shade=lambda p: DECK_TONE)
        if box:  # a steep pit, or the deck inside the box shows through its sides
            fan(solid, box, [*np.mean(box, axis=0)[:2], EDGE[0] - BOX_PIT], "matt", DECK_TONE)


def under_box():
    """The outline of the deck's air conditioner, a little inside its sides, anticlockwise from above: there the deck is open."""
    k, left, right, near, far_out, _ = DECK_BOX
    places = ((near + INTO, left + INTO), (far_out - INTO, left + INTO), (far_out - INTO, right - INTO), (near + INTO, right - INTO))
    return [on_side(k, a, s, EDGE[0]) for a, s in places]


def cab_side(solid, k):
    """Dark wall, two panes, black band and roof of one side. Each level gives the corners that its two neighbours share."""
    out, _ = facing(k)
    solid.face([*across(k, WALL_FOOT, 2), *across(k, FOLD, 2)[::-1]], "cab")
    solid.strip(across(k, FOLD, 2), across(k, SILL, 3), "cab", out)
    sill, head = across(k, SILL, 3), across(k, HEAD, 3)
    for n in range(2):
        solid.face([sill[n], sill[n + 1], head[n + 1], head[n]], "glass", [in_spot("ramp", 0.5, up) for up in (0, 0, 1, 1)])
    solid.strip(across(k, HEAD, 3), across(k, RIM, 2), "cab", out)
    for low, high in pairwise((RIM, RIM_IN, ROOF, ROOF_AT_CAP)):
        solid.face([*across(k, low, 2), *across(k, high, 2)[::-1]], "matt", shade=ROOF_EDGE_SHADE if low == RIM_IN else 1.0)
    # What is closed in behind the black band, here and in ceiling and cap, has its paint: the app draws such faces through it as dashes.
    solid.face([*across(k, ROOF_AT_CAP, 2), *across(k, PIT, 2)[::-1]], "cab")
    solid.face([*across(k, PIT, 2), np.array([0, 0, PIT[0]])], "cab")


# ================================================================ what stands on the walls and on the deck
def ledge(name, k, ends, profile, paints, side):
    """A closed part that stands out from side k: its profile in a and z, carried from one s to another.

    paints has the material and the shade of the face after each point of the profile, and the way it is lit as, out and up,
    where that is not its own; side is the material of its two ends.
    """
    solid, out = Solid(name), facing(k)[0]
    loops = [[on_side(k, a, s, z) for a, z in profile] for s in ends]
    middle = np.mean(loops[0] + loops[1], axis=0)
    for n, (material, shade, *lit) in enumerate(paints):
        m = (n + 1) % len(profile)
        corners = [loops[0][n], loops[1][n], loops[1][m], loops[0][m]]
        way, up = lit[0] if lit else (0, 0)
        uvs = [in_tile(k, s, profile[i][1] + profile[i][0]) for s, i in ((ends[0], n), (ends[1], n), (ends[1], m), (ends[0], m))]
        normals = [normalised(out * way + [0, 0, up])] * 4 if (way, up) != (0, 0) else None
        solid.face(corners, material, uvs, normals, [shade] * 4, np.mean(corners, axis=0) - middle)
    for loop in loops:
        solid.face(loop, side, None, None, 1.0, np.mean(loop, axis=0) - middle)
    return solid


def block_out(name, k, ends, foot, head, out, material, top=None):
    """A box on side k, so far out from the wall: its back goes on inside the wall, cut on the wall's slope."""
    profile = [(wall_a(foot) - INTO, foot), (wall_a(foot) + out, foot), (wall_a(head) + out, head), (wall_a(head) - INTO, head)]
    paints = [(material, UNDERSIDE), (material, 1.0), top or (material, 1.0), (material, 1.0)]
    return ledge(name, k, ends, profile, paints, material)


def build_canopy(k):
    """A closed slab whose top falls outward and whose dark underside rises to the wall. On some sides its front and ends are dark too."""
    (foot, head), front = CANOPY, wall_a(sum(CANOPY) / 2) + CANOPY_OUT
    profile = [(wall_a(foot) - INTO, foot), (front, foot - CANOPY_FALL), (front, head - CANOPY_FALL), (wall_a(head) - INTO, head)]
    edge = "dark" if k in CANOPY_DARK else "wall"
    return ledge("canopy", k, CANOPIES[k], profile, [("dark", 1.0), (edge, 1.0), ("matt", DECK_TONE), ("wall", 1.0)], edge)


def build_pipe():
    """The pipe on the east side: one straight bar on the wall, bent only where the wall meets the skirt."""
    solid, loops = Solid("pipe"), []
    s_at = lambda z: float(PIPE_S[0] + (PIPE_S[1] - PIPE_S[0]) * z / PIPE_TOP)
    rows = [PIPE_FOOT, *GROUND_ROWS, PIPE_TOP]
    for z in rows:
        out = [(wall_a(z) - INTO, -1), (wall_a(z) + PIPE, -1), (wall_a(z) + PIPE, 1), (wall_a(z) - INTO, 1)]
        loops.append([on_side(PIPE_SIDE, a, s_at(z) + side * PIPE / 2, z) for a, side in out])
    for (low, high), (z, above) in zip(pairwise(loops), pairwise(rows)):
        for i in range(4):
            j = (i + 1) % 4
            shades = [ground_shade(h) for h in (z, z, above, above)]
            solid.face([low[i], low[j], high[j], high[i]], "dark", shade=shades)
    solid.face(loops[-1], "dark")
    solid.face(loops[0][::-1], "dark", shade=ground_shade(PIPE_FOOT))
    return solid


def build_fittings():
    """Beam, ledges, canopies, air conditioner, lamps and pipe."""
    made, lit_as_front = [], ("wall", 1.0, (1.0, 0.3))
    for k in range(5):
        half = wall_a(BEAM[1]) * TURN - CUT
        # Its narrow top is lit as its front: from 300 m it is thinner than a pixel, and a bright top drew a row of dashes.
        made.append(block_out("beam", k, (-half, half), *BEAM, BEAM_OUT, "wall", lit_as_front))
    made += [block_out("ledge", k, (left, right), *upright, "wall", lit_as_front) for k, (left, right, *upright) in LEDGES.items()]
    made += [build_canopy(k) for k in CANOPIES]
    k, left, right, *upright = WALL_BOX
    made.append(block_out("air conditioner", k, (left, right), *upright, "wall"))
    made += [block_out("wall lamp", k, (left, left + LAMP_WIDE), *LAMP, "dark") for k, left in LAMP_AT.items()]
    return [*made, build_pipe()]


def rail_line(a):
    """The line of the rail, or one beside it: its corners are cut as the deck's are."""
    line = [p[:2] for p in ten((0, RAIL_A))]
    return inset(line, RAIL_A - a)


def post_places():
    """Every post of the rail: its place on the rail's line and the way it looks."""
    for k in range(5):
        yield from ((on_side(k, RAIL_A, s, 0), facing(k)[0]) for s in POSTS)
        yield (cut_side((k - 1) % 5, (0, RAIL_A))[1] + cut_side(k, (0, RAIL_A))[0]) / 2, corner_way(k)


def build_deck():
    """The two rails, their posts, and the air conditioner."""
    near, far, made = rail_line(RAIL_A - RAIL / 2), rail_line(RAIL_A + RAIL / 2), []
    for top in RAIL_TOPS:
        foot = top - RAIL
        made.append(hoop("rail", [lift(far, foot), lift(far, top), lift(near, top), lift(near, foot)], "rail"))
    foot, head = (EDGE[0] - 0.01, EDGE[0] - 0.03), (RAIL_TOPS[0] - 0.012, RAIL_TOPS[0] - 0.038)  # cut slanting inside deck and rail
    made += [stick("rail post", spot - way * POST_IN, way, RAIL, foot, head, "rail") for spot, way in post_places()]
    k, left, right, near_a, far_a, top = DECK_BOX
    profile = [(near_a, EDGE[0] - 0.06), (far_a, EDGE[0] - 0.02), (far_a, top), (near_a, top)]
    return [*made, ledge("air conditioner on the deck", k, (left, right), profile, [("box", UNDERSIDE), *[("box", 1.0)] * 3], "box")]


# ================================================================ cab and roof
def bar(name, way, ends, inner, outer, cuts):
    """A closed bar from its low end to its high one, turned to face away from the axis.

    ends are the distance and the height of the middle of its inner face, inner and outer the widths of its two faces at
    either end, cuts how much farther along the bar its outer face ends than its inner one. The inner face is lit as if it
    stood upright, so that the three bars the eye reads as one have one tone. The sides are lit as the outer face: they stand
    3 cm proud of the glass, less than a pixel, and lit by themselves they drew bright dashes beside the bar.
    """
    side = np.array([-way[1], way[0], 0])
    low, high = (way * a + [0, 0, z] for a, z in ends)
    along = (high - low) / (high[2] - low[2])
    loops = []
    for centre, near, far, cut in zip((low, high), inner, outer, cuts):
        section = [(0, near / 2), (0, -near / 2), (1, -far / 2), (1, far / 2)]  # anticlockwise, from the left of the inner face
        loops.append([centre + way * out * BAR_DEEP + side * s + along * cut * out for out, s in section])
    solid, (base, top) = Solid(name), loops
    front = normalised(np.cross(base[3] - base[2], top[2] - base[2]))
    for i, normal in enumerate((-way, front - 0.2 * side, front, front + 0.2 * side)):
        j = (i + 1) % 4
        solid.face([base[i], base[j], top[j], top[i]], "cab", None, [normalised(normal)] * 4)
    solid.face(top, "cab")
    solid.face(base[::-1], "cab")
    return solid


LEAN = (HEAD[1] - SILL[1]) / (HEAD[0] - SILL[0])  # how far out the glass goes for each metre up


class Sight(NamedTuple):
    """One of the ten lines of bars as the eye sees it: its way, how much farther out than a it stands, and its bar on the glass."""

    way: np.ndarray
    far: float
    wide: float
    proud: float

    def glass(self, z):
        """How far out the glass stands at a height, or its line runs on under the sill and over the head."""
        return (SILL[1] + LEAN * (z - SILL[0])) * self.far

    def inner(self, z):
        """How far out the inner face of the bar on the glass stands at a height."""
        return self.glass(z) + self.proud - BAR_DEEP

    def width(self, a):
        """How wide an inner face so far out is. It grows with the distance, so that the edges of all three bars are one straight line for the eye."""
        return self.wide * a / self.inner(SILL[0])


def sights():
    """In the middle and at the left corner of each side."""
    for k in range(5):
        yield Sight(corner_way(k), CORNER, CORNER_BAR, CORNER_PROUD)
        yield Sight(facing(k)[0], 1.0, MIDDLE_BAR, BAR_PROUD)


def build_bars():
    """On each line a bar on the glass, one over it to the ceiling and one under it to the deck."""
    made = []
    for sight in sights():
        cut = 0.05 if sight.far == 1 else 0.03  # a corner bar's sides stand free of the walls, and a long point would show there
        z_low, z_high = SILL[0], HEAD[0]
        # the outer edges end at the sill and at the head; the inner ones go on behind wall and band
        ends = [(sight.inner(z_low - cut), z_low - cut), (sight.inner(z_high + cut), z_high + cut)]
        made.append(bar("bar", sight.way, ends, [sight.width(a) for a, _ in ends], [sight.wide] * 2, (cut, -cut)))
        start = HEAD[0] - OVER_START
        ends = [(sight.glass(start) - OVER_BEHIND, start), ((CEILING[2][1] - OVER_PAST) * sight.far, CEILING[2][0] + OVER_INTO)]
        ends = [(a - BAR_DEEP / 2, z) for a, z in ends]
        inner = [sight.width(a) for a, _ in ends]
        made.append(bar("bar over the glass", sight.way, ends, inner, [w - BAR_NARROWS for w in inner], (0.05, -0.03)))
        near = UNDER_A - BAR_DEEP / 2
        if sight.far > 1:  # 3 cm clear of the two walls that meet beside it
            narrow = (CORNER_BAR - BAR_NARROWS) / 2
            near = (WALL_FOOT[1] - INTO - narrow * math.sin(math.radians(36))) * CORNER - BAR_DEEP
        inner = [sight.width(near)] * 2
        ends = [(near, UNDER_FOOT), (near, UNDER_TOP)]
        made.append(bar("bar under the glass", sight.way, ends, inner, [w - BAR_NARROWS for w in inner], (0.03, -0.06)))
    return made


def build_ceiling():
    """The dark slab over the controller's head: a shallow hood, short of the glass all round."""
    solid = Solid("ceiling")
    middle, fold, edge, top = CEILING
    rings = [five(level) for level in (fold, edge, top)]
    fan(solid, rings[0][::-1], (0, 0, middle[0]), "dark")
    for (low, high), paint in zip(pairwise(rings), ("dark", "cab")):
        around(solid, low, high, paint)
    solid.face(rings[-1], "cab")
    return solid


def roof_at(u, v):
    """The roof's height: on the cap, on the deck, or on the inner side of the edge."""
    line = [*CAP[:0:-1], (ROOF_AT_CAP[0], CAP[1][1] + 1e-6), ROOF, RIM_IN]
    return float(np.interp(a_of((u, v)), [a for _, a in line], [z for z, _ in line]))


def build_whip(u, v, tip, red):
    """A whip from inside the roof to its tip, painted in thirds where its middle one is red."""
    solid, top = Solid("whip"), roof_at(u, v)
    thirds = [top + (tip - top) * n / 3 for n in (1, 2)] if red else []
    levels = [(top - WHIP_DEEP + 0.02, top - WHIP_DEEP - 0.02), *((z, z) for z in (*thirds, tip))]
    loops = [square((u, v), (u, v), WHIP, *level) for level in levels]
    for (low, high), paint in zip(pairwise(loops), ("white", "red", "white")):
        around(solid, low, high, paint)
    solid.face(loops[-1], "white")
    solid.face(loops[0][::-1], "white")
    return solid


def build_roof():
    """The raised cap and the whips."""
    cap = Solid("roof cap")
    rings = [five(level) for level in CAP[:-1]]
    for low, high in pairwise(rings):
        around(cap, low, high, "matt")
    fan(cap, rings[-1], (0, 0, CAP[-1][0]), "matt")
    fan(cap, rings[0][::-1], (0, 0, CAP_HOLLOW), "cab")
    return [cap, *(build_whip(*whip) for whip in WHIPS)]


# ================================================================ images and materials
def linear(paint):
    return textures.to_linear(textures.rgb(PAINTS[paint][1] if paint in PAINTS else paint))


def soft_noise(reach_u, reach_v):
    """Even, soft noise from -1 to 1 that wraps both ways. Its patches are about so many pixels wide and high."""
    steps = np.fft.fftfreq(TILE) * TILE
    fall = np.exp(-(((steps[:, None] * reach_v) ** 2 + (steps[None, :] * reach_u) ** 2) / TILE**2) / 2)
    fall[(np.abs(steps) < 3)[:, None] & (np.abs(steps) < 3)[None, :]] = 0  # no patch as big as the tile, or the eye finds the repeat
    made = np.fft.ifft2(np.fft.fft2(rng.standard_normal((TILE, TILE))) * fall).real
    return np.clip(made / (2.5 * made.std()), -1, 1)


def draw_wall():
    """Painted wall: soft mottling and faint upright streaks, with no joint and no mark that stands out."""
    streaks = np.clip(soft_noise(9, 420), 0, 1)
    tone = 1 + MOTTLE * soft_noise(70, 90) - STREAK * (streaks - streaks.mean())
    return textures.to_srgb(np.minimum(linear("wall") * tone[:, :, None], 1))


def draw_window(high, wide):
    """A dark pane, a little lighter at its head, in a thin pale frame."""
    up = np.linspace(0, 1, high)[:, None, None]
    pane = np.tile(linear("pane") * (0.8 + 0.3 * up), (1, wide, 1))
    frame_u, frame_v = round(WINDOW_FRAME / 0.55 * wide), round(WINDOW_FRAME * high)  # of a window 0.55 m wide and 1 m high
    pane[:frame_v], pane[-frame_v:], pane[:, :frame_u], pane[:, -frame_u:] = [linear(PANE_BARS)] * 4
    return pane


def draw_entrance(high, wide):
    """The entrance's panes with their bars and head, and its light: strongest at the head."""
    up, metre = np.linspace(0, 1, high)[:, None, None], wide / (2 * ENTRANCE)
    s = (np.arange(wide) + 0.5) / metre - ENTRANCE
    bars = np.any([np.abs(s - place) < ENTRANCE_BAR / 2 for place in (*ENTRANCE_BARS, -ENTRANCE, ENTRANCE)], axis=0)
    solid = np.tile(bars, (high, 1))
    solid[-round(ENTRANCE_BAR * metre) :] = True
    colour = np.where(solid[:, :, None], linear(PANE_BARS), linear("pane") * (0.8 + 0.3 * up))
    return colour, np.where(solid[:, :, None], 0, np.array(ENTRANCE_LIGHT) * (ENTRANCE_FALL + (1 - ENTRANCE_FALL) * up))


def draw_sheet():
    """The sheet of the cab's glass, a window, a slot and the entrance: colour, and light at night. Each runs on into its gutter."""
    colour, glow = np.tile(linear("pane"), (SHEET, SHEET, 1)), np.zeros((SHEET, SHEET, 3))
    pictures = {}
    for name, (_, _, wide, high) in SPOTS.items():
        up = np.linspace(0, 1, high)[:, None, None]
        if name == "ramp":
            ramp = textures.to_linear(textures.rgb(PAINTS["glass"][1]) * (1 - up) + textures.rgb(GLASS_HEAD) * up)
            light = np.array(CAB_LIGHT[0]) * (1 - up) + np.array(CAB_LIGHT[1]) * up
            pictures[name] = [np.tile(part, (1, wide, 1)) for part in (ramp, light)]
        elif name == "entrance":
            pictures[name] = draw_entrance(high, wide)
        else:
            pane = draw_window(high, wide) if name == "window" else np.tile(linear("pane") * (0.8 + 0.3 * up), (1, wide, 1))
            pictures[name] = pane, np.zeros((high, wide, 3))
    for name, drawn in pictures.items():
        left, foot, wide, high = SPOTS[name]
        spot = slice(foot - GUTTER, foot + high + GUTTER), slice(left - GUTTER, left + wide + GUTTER)
        for sheet, part in zip((colour, glow), drawn):
            sheet[spot] = np.pad(part, ((GUTTER, GUTTER), (GUTTER, GUTTER), (0, 0)), mode="edge")
    return textures.to_srgb(np.minimum(colour, 1)), textures.to_srgb(glow)


def make_materials():
    """The wall has a tile of its own, both kinds of glass read the sheet, and the rest are one colour each."""
    base, glow = (textures.image(name, pixels) for name, pixels in zip(("sheet_base", "sheet_glow"), draw_sheet()))
    images = {"wall": {"base": textures.image("wall", draw_wall())}} | {key: {"base": base, "glow_image": glow} for key in ("glass", "pane")}
    made = {}
    for key, (name, colour, rough, shine) in PAINTS.items():
        own = images.get(key, {})
        made[key] = textures.material(name, "#FFFFFF" if own else colour, rough, reflection=shine, **own)
    return made


def build():
    solids = [build_shell(), *build_fittings(), *build_deck(), *build_bars(), build_ceiling(), *build_roof()]
    return to_object("kapc tower", solids, make_materials())


# ================================================================ measures
def far(probe, k, z, s=0.8):
    """How far from the axis side k stands at a height, met from outside it. At this s no wall has a part that stands out at the heights asked for."""
    out, _ = facing(k)
    start = 4.7 if EDGE[0] < z < SILL[0] else 9.0
    return float(probe.hit(on_side(k, start, s, z), -out)[0] @ out)


def down(probe, u, v, top=90):
    return float(probe.hit((u, v, top), (0, 0, -1))[0][2])


def on_wall(probe, k, s, z):
    """What a level ray from outside meets on side k: point, material and triangle."""
    return probe.hit(on_side(k, 12, s, z), -facing(k)[0])


def pieces(model):
    """Every closed shape of the model: its material and its corners."""
    kind = lambda part: model.materials[model.material[part["triangles"][0]]]["name"]
    return [(kind(part), model.corners[part["triangles"]].reshape(-1, 3)) for part in measure.shells(model)]


def units(corners):
    """The outward way of each triangle."""
    return normalised(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]))


def measure_shape(report, model, probe):
    """Gates 3, 4 and 5."""
    points = model.corners.reshape(-1, 3)
    report.near("lowest", points[:, 2].min(), SKIRT, 0.01)
    report.near("highest", points[:, 2].max(), 22.7, 0.25)
    report.at_most("farthest from the axis", np.linalg.norm(points[:, :2], axis=1).max(), 7.7)
    for z, target in ((0.5, 6.15), (5, 5.70), (9, 5.30), (13, 4.90)):
        found = [far(probe, k, z) for k in range(5)]
        report.near(f"wall at {z} m, axis to the middle of a side", np.mean(found), target, 0.10)
        report.at_most(f"wall at {z} m, spread of its five sides", max(found) - min(found), 0.01)
    off = []
    for k, wanted in enumerate((22.6, 310.6, 238.6, 166.6, 94.6)):
        way = units(model.corners[[on_wall(probe, k, 0.8, 9)[2]]])[0]
        off.append(abs((AXIS - math.degrees(math.atan2(way[1], way[0])) - wanted + 180) % 360 - 180))
    report.at_most("sides, farthest from their bearings, degrees", max(off), 0.5)


def measure_corners(report, probe):
    """Gate 6: the cut corners and the dark slots in them, met by rays straight at each corner."""
    wide, slot, names = [], [], set()
    for k in range(5):
        way = corner_way(k)
        side = np.array([-way[1], way[0], 0])
        for z in (1.0, 8.0, 13.0):
            steps = np.arange(-0.3, 0.3, 0.002)
            hits = [probe.hit(way * 9 + side * s + [0, 0, z], -way) for s in steps]
            depth = np.array([h[0] @ way for h in hits])
            wide.append((depth > depth.max() - 0.004).sum() * 0.002)
            slot.append(sum(h[1] == "dark_gap" for h in hits) * 0.002)
            names.add(hits[len(hits) // 2][1])
        top = probe.hit(way * 9 + [0, 0, EDGE[0] - 0.05], -way)
        report.near(f"cut corner {k}, deck's edge there", float(top[0] @ way), EDGE[1] * CORNER - CUT * math.cos(math.radians(54)), 0.01)
    report.near("cut corners, narrowest", min(wide), 0.45, 0.02)
    report.near("cut corners, widest", max(wide), 0.45, 0.02)
    report.near("corner slots, narrowest", min(slot), SLOT_WIDE, 0.01)
    report.near("corner slots, widest", max(slot), SLOT_WIDE, 0.01)
    report.near(f"corner slots, materials in their middle: {sorted(names)}", int(names == {"dark_gap"}), 1, 0)


def measure_deck(report, probe):
    """Gate 7."""
    report.near("deck", down(probe, *on_side(3, 4.4, 0.8, 0)[:2]), 13.70, 0.10)
    report.near("deck, outer edge", np.mean([far(probe, k, 13.6) for k in range(5)]), 4.95, 0.10)
    report.near("deck, foot of its edge", probe.hit(on_side(3, 4.92, 0.8, 9), (0, 0, 1))[0][2], 13.42, 0.10)
    report.near("top rail, top", down(probe, *on_side(3, RAIL_A, 0.8, 0)[:2]), 14.90, 0.10)
    met = [probe.hit(spot + way + [0, 0, 14.6], -way) for spot, way in post_places()]
    near = [h is not None and h[1] == "rail_grey" and math.dist(h[0][:2], spot[:2]) < 0.06 for h, (spot, _) in zip(met, post_places())]
    report.near("rail posts", sum(near), 20, 0)


def measure_cab(report, probe):
    """Gates 8 and 9."""
    report.near("glass foot, middle of a side", np.mean([far(probe, k, 15.81) for k in range(5)]), 3.42, 0.10)
    report.near("glass head, middle of a side", np.mean([far(probe, k, 17.74) for k in range(5)]), 3.94, 0.10)
    names = [on_wall(probe, k, 0.8, z)[1] for k in range(5) for z in (15.79, 15.81, 17.74, 17.76)]
    wanted = ["cab_dark", "cab_glass", "cab_glass", "cab_dark"] * 5
    report.near("glass begins at 15.80 and ends at 17.75 m, places that differ", sum(a != b for a, b in zip(names, wanted)), 0, 0)
    lean = (HEAD[1] - SILL[1]) / (HEAD[0] - SILL[0])
    off = [abs(far(probe, k, z) - (SILL[1] + lean * (z - SILL[0]))) for k in range(5) for z in (17.8, 18.4, 18.95)]
    report.at_most("black band, farthest from the glass's plane", max(off), 0.03)
    panes = [on_wall(probe, k, s, 16.8)[1] for k in range(5) for s in (-1.3, 1.3)]
    report.near("panes", panes.count("cab_glass"), 10, 0)
    report.near("roof edge, top", down(probe, *on_side(0, 4.2, 0.8, 0)[:2]), 19.00, 0.10)
    report.near("roof edge, a", np.mean([far(probe, k, 18.99) for k in range(5)]), 4.27, 0.10)
    report.near("roof deck at a 3.65", down(probe, *on_side(3, 3.65, 0.3, 0)[:2]), 18.60, 0.10)
    report.near("roof deck, outer line", down(probe, *on_side(3, 3.50, 0.3, 0)[:2]), 18.60, 0.10)
    report.near("raised cap, middle", down(probe, 0, 0), 19.20, 0.10)


def look_from(probe, turn, up, eye=EYE):
    """The first thing within 10 m of the eye in a direction, in degrees."""
    t, e = math.radians(turn), math.radians(up)
    return probe.hit((0, 0, eye), (math.cos(e) * math.cos(t), math.cos(e) * math.sin(t), math.sin(e)), 10)


def is_bar(hit):
    """Whether a ray met a window bar: the cab's dark paint, inside the rail."""
    return hit is not None and hit[1] == "cab_dark" and a_of(hit[0]) < 4.2


def measure_bars(report, model, probe):
    """Gate 10: each bar without a gap from the ceiling to the deck, and where its foot ends."""
    turns = [(-36 + 36 * n, CORNER if n % 2 == 0 else 1.0) for n in range(10)]
    heights = (13.9, 14.6, 15.6, 16.5, 17.5)
    at = lambda z: SILL[1] + (HEAD[1] - SILL[1]) / (HEAD[0] - SILL[0]) * (z - SILL[0]) if z > SILL[0] else UNDER_A
    met = [all(is_bar(look_from(probe, turn, math.degrees(math.atan2(z - EYE, at(z) * far_out)))) for z in heights) for turn, far_out in turns]
    report.near(f"window bars met at {heights} m", sum(met), 10, 0)
    whole = 0
    for turn, far_out in turns:
        low = math.degrees(math.atan2(EDGE[0] + 0.01 - EYE, WALL_FOOT[1] * far_out))
        high = math.degrees(math.atan2(CEILING[2][0] - EYE, CEILING[2][1] * far_out))
        rays = np.arange(low, high, 0.1)  # under 0.01 m at the bars
        whole += all(is_bar(look_from(probe, turn + side, up)) for up in rays for side in (-0.5, 0, 0.5))
    report.near("window bars without a gap from the deck to the ceiling", whole, 10, 0)
    feet = [q for name, q in pieces(model) if name == "cab_dark" and q[:, 2].min() < 14 and 15.8 < q[:, 2].max() < 16.2 and len(q) < 100]
    report.near("window bars that go down to the deck", len(feet), 10, 0)
    report.at_most("window bars, farthest foot from the deck's top", max((abs(q[:, 2].min() - EDGE[0]) for q in feet), default=9), 0.06)
    clear = [WALL_FOOT[1] - max(a_of(p) for p in q) for q in feet]
    report.near("window bars, least gap to the dark wall's foot", min(clear, default=0), 0.03, 0.005)
    off, shift = [], []
    for turn, far_out in turns:
        level = -np.array([math.cos(math.radians(turn)), math.sin(math.radians(turn)), 0])
        for z, a in ((14.5, UNDER_A), (16.8, at(16.8)), (17.98, CEILING[2][1])):  # one of each of the three pieces
            hit = look_from(probe, turn, math.degrees(math.atan2(z - EYE, a * far_out)))
            off.append(math.degrees(math.acos(np.clip((model.normals[hit[2]] @ level).min(), -1, 1))) if is_bar(hit) else 90)
        # how wide the bar looks just over and just under each place where one piece gives way to the next
        for up in (math.degrees(math.atan2(UNDER_TOP - EYE, (UNDER_A - BAR_DEEP / 2) * far_out)), 16.0 if far_out == 1 else 12.5):
            sides = [sum(is_bar(look_from(probe, turn + s, up + d)) for s in np.arange(-2, 2, 0.01)) for d in (-0.6, 0.6)]
            shift.append(abs(sides[0] - sides[1]) * 0.01)
    report.at_most("window bars, inner faces: farthest normal from level and toward the axis, degrees", max(off), 0.5)
    report.at_most("window bars, change in width where one piece meets the next, degrees", max(shift), 0.10)


def measure_view(report, model, probe):
    """Gates 11 to 14: what stands before the controller's eye."""
    name = lambda h: f"{h[1]} at {h[0][2]:.1f} m"
    ahead = [look_from(probe, turn, up) for turn in range(0, 360, 2) for up in range(-3, 15)]
    wrong = sorted({name(h) for h in ahead if h and not is_bar(h)})
    report.near(f"rays 3 below to 14 above that meet anything but bars: {wrong}", len(wrong), 0, 0)
    below = [(AXIS - turn, low, look_from(probe, turn, -low)) for turn in range(0, 360, 2) for low in range(4, 26)]
    seen = lambda h, b: is_bar(h) or h[1] in ("rail_grey", "matt_top") or (h[1] == "deck_box" and 299 <= b % 360 <= 316)
    wrong = sorted({name(h) for b, _, h in below if h and not seen(h, b)})
    report.near(f"rays 4 to 25 below that meet anything but bars, rails, posts, deck and air conditioner: {wrong}", len(wrong), 0, 0)
    high = [look_from(probe, turn, -low) for turn in np.arange(0, 360, 0.5) for low in np.arange(0, 14.01, 0.5)]
    report.near("rays down to 14 below that meet anything but a bar", sum(bool(h and not is_bar(h)) for h in high), 0, 0)
    above = [look_from(probe, turn, up) for turn in range(0, 360, 2) for up in range(26, 89, 2)]
    report.near("rays 26 to 88 above that miss the ceiling", sum(h is None or h[1] != "dark_gap" for h in above if not is_bar(h)), 0, 0)
    p, way = model.corners, units(model.corners)
    near = (np.linalg.norm(p[:, :, :2], axis=2).max(1) < 5) & (p[:, :, 2].min(1) >= 13.75) & (p[:, :, 2].max(1) <= 18.0)
    front = np.einsum("ij,ij->i", way, np.array([0, 0, EYE]) - p[:, 0]) > 1e-6
    ours = np.zeros(len(p), bool)
    for part in measure.shells(model):
        q = p[part["triangles"]].reshape(-1, 3)
        ours[part["triangles"]] = np.ptp(q[:, 2]) > 20  # the one shape with walls, glass and roof
    skip = np.isin(model.material, [model.material_named(n) for n in ("rail_grey", "deck_box", "cab_dark")]) & ~ours
    report.near("faces turned to the eye near it, bars, rails, posts and air conditioner apart", int((near & front & ~skip).sum()), 0, 0)


def measure_fittings(report, model, probe):
    """Gates 15 and 16."""
    parts = pieces(model)
    whips = [q for name, q in parts if name in ("whip_white", "whip_red")]
    tips = sorted(float(q[:, 2].max()) for q in whips)
    report.near("whips", len(whips), 9, 0)
    report.near("whips, highest tip", tips[-1], 22.7, 0.25)
    report.near("whips, lowest tip", tips[0], 20.1, 0.25)
    report.at_most("whips, farthest tip from its height", max(abs(a - b) for a, b in zip(tips, sorted(w[2] for w in WHIPS))), 0.01)
    for k, count in enumerate((2, 1, 0, 0, 3)):
        found = sum(on_wall(probe, k, (left + right) / 2, (foot + head) / 2)[1] == "shaft_glass" for left, right, foot, head in WINDOWS.get(k, ()))
        report.near(f"windows on side {k}, those of the brief that are met", found, count, 0)
        grid = [(s, z) for s in np.arange(-3.213, 3.21, 0.1) for z in np.arange(4.263, 13.3, 0.1)]
        cells = [c for c in cells_of(k) if c.material == "pane"]
        extra = [p for p in grid if on_wall(probe, k, *p)[1] == "shaft_glass" and not any(c.holds(*p) for c in cells)]
        report.near(f"glass on side {k} over 4.2 m outside those windows", len(extra), 0, 0)
    for k, count in ((0, 3), (1, 1), (4, 0)):
        steps = [on_wall(probe, k, s, 1.0)[1] == "shaft_glass" for s in np.arange(-4.0, 4.09, 0.01)]
        report.near(f"dark slots of the ground floor on side {k}", sum(b and not a for a, b in pairwise(steps)), count, 0)
    tops = []
    for k, (left, right) in CANOPIES.items():
        tops.append(down(probe, *on_side(k, wall_a(CANOPY[1]) + 0.02, (left + right) / 2, 0)[:2], top=3.8))
    report.near("canopies", sum(abs(z - CANOPY[1]) < 0.1 for z in tops), 3, 0)
    report.at_most("canopies, farthest top from 3.60 m", max(abs(z - CANOPY[1]) for z in tops), 0.10)
    beam = [probe.hit(on_side(k, 9, 3.0, 4.05), -facing(k)[0])[0] @ facing(k)[0] - wall_a(4.05) for k in range(5)]
    report.near("beam, how far it stands out", np.mean(beam), BEAM_OUT, 0.02)


def measure_added(report, probe):
    """Gate 16: the dark canopy, the ledges, the wall lamps, and what the ledges must not cover."""
    met = lambda k, s, z: on_wall(probe, k, s, z)
    proud = lambda k, s, z: float(met(k, s, z)[0] @ facing(k)[0] - wall_a(z))
    for s in (-1.7, 0.7):
        report.near(f"north-west canopy at s {s}, 3.3 m: how far out", proud(1, s, 3.3), CANOPY_OUT, 0.05)
        report.near(f"north-west canopy at s {s}, 3.3 m: dark", int(met(1, s, 3.3)[1] == "dark_gap"), 1, 0)
    report.near("north-west wall beside its canopy, s 1.0: how far out", proud(1, 1.0, 3.3), 0, 0.01)
    report.near("north-west wall under its canopy: wall", int(met(1, 0.0, 2.7)[1] == "shaft_wall"), 1, 0)
    for k, z, out in ((3, 2.90, 0.35), (2, 2.55, 0.20)):
        report.near(f"ledge on side {k} at {z} m, how far out", proud(k, 0.0, z), out, 0.02)
    for k, s in ((1, 0.2), (3, 0.2), (2, 1.0)):
        report.near(f"wall lamp on side {k}, met", int(met(k, s, 4.75)[1] == "dark_gap"), 1, 0)
    report.near("air conditioner on the wall: the wall's paint", int(met(0, -2.9, 4.5)[1] == "shaft_wall"), 1, 0)
    step = (LOUVRES[1] - LOUVRES[0] - LOUVRE_LINE) / (LOUVRE_COUNT - 1)
    lines = [met(3, s, LOUVRES[0] + n * step + LOUVRE_LINE / 2)[1] == "dark_gap" for n in range(LOUVRE_COUNT) for s in (-3.3, 0.0, 2.6, 3.3)]
    report.near("louvres seen from straight in front, places", sum(lines), len(lines), 0)
    heads = [met(3, s, ENTRANCE_TOP - 0.02)[1] == "shaft_glass" for s in (-1.3, -0.5, 0.5, 1.3)]
    report.near("entrance's head seen from straight in front, places", sum(heads), len(heads), 0)


def wall_colour(look, probe):
    """The wall's base colour, a median over all five sides where nothing darkens it."""
    spots = [look.base(on_wall(probe, k, s, z)) for k in range(5) for s in np.arange(-3, 3.1, 0.37) for z in np.arange(5.6, 12.6, 0.61)]
    return np.median(spots, axis=0)


def measure_tones(report, look, probe):
    """Gates 6 and 16: the flush parts that are a darker tone of the wall, each beside the wall at its own height."""
    wall = wall_colour(look, probe)

    def off(hits, z, tone):
        """How far their median is from that part of the wall's colour, or 1 where one of them is no wall."""
        if any(h[1] != "shaft_wall" for h in hits):
            return 1.0
        return float(np.abs(np.median([look.base(h) for h in hits], axis=0) / (wall * ground_shade(z)) / tone - 1).max())

    along = np.linspace(-0.2, 0.2, 9)
    for k, places in ((0, (0.20, 1.42, 2.64, 3.78)), (1, (-3.40, -2.30, 1.05, 2.15)), (4, (0.00, 1.02))):
        worst = max(off([on_wall(probe, k, s + d, 1.0) for d in along], 1.0, 0.55) for s in places)
        report.near(f"half-tone slots on side {k}, {len(places)} of them: farthest from 0.55 of the wall, parts", worst, 0, 0.05)
    # beside the ledges, 0.02 m from them: under each the wall is 0.81 of its own colour there, over each 0.907
    for k, s, foot, head in ((3, 2.3, 2.82, 3.00), (2, 0.0, 2.47, 2.65)):
        for place, z, tone in (("under", foot - 0.02, 0.81), ("over", head + 0.02, 0.907)):
            shadow = off([on_wall(probe, k, s + d, z) for d in along], z, tone)
            report.near(f"wall just {place} the ledge on side {k}: from {tone} of the wall, parts", shadow, 0, 0.05)
    lintel = off([on_wall(probe, 4, 2.7 + d, 1.55) for d in along], 1.55, 0.55)
    report.near("lintel on the east side: from 0.55 of the wall, parts", lintel, 0, 0.05)
    for z in (4.0, 6.9, 9.7):
        lines = [(corner_way(k), np.array([-corner_way(k)[1], corner_way(k)[0], 0])) for k in range(5)]
        worst = max(off([probe.hit(way * 9 + side * d * 0.75 + [0, 0, z], -way) for d in along], z, 0.60) for way, side in lines)
        report.near(f"corner slots crossed at {z} m, all five: farthest from 0.60 of the wall, parts", worst, 0, 0.05)


def share_corner(one, other):
    """Whether two triangles meet in a corner, as the faces on both sides of a fold do."""
    return bool((np.linalg.norm(one[:, None] - other[None, :], axis=2) < 1e-3).any())


def measure_levels(report, model):
    """Gate 17: level faces, and what lies parallel to them within 0.02 m, of whatever shape."""
    way, p, near = units(model.corners), model.corners, []
    tree = BVHTree.FromPolygons(p.reshape(-1, 3).tolist(), np.arange(3 * len(p)).reshape(-1, 3).tolist())
    for t in np.flatnonzero(np.abs(way[:, 2]) > 0.99):
        for spot in (p[t].mean(0), *(p[t] * 0.8 + p[t].mean(0) * 0.2)):
            others = [i for _, _, i, _ in tree.find_nearest_range(Vector(spot), 0.0195) if i != t and not share_corner(p[i], p[t])]
            if any(abs(way[i] @ way[t]) > 0.99 and abs((p[i][0] - spot) @ way[t]) > 1e-4 for i in others):
                near.append(spot)
    report.near("places on level faces within 0.02 m of another level face", len(near), 0, 0)
    if near:
        report.note("where level faces lie too close, first ten", [np.round(s, 2).tolist() for s in near[:10]])


def measure_paint(report, model):
    """Every material as the brief's table has it."""
    pictures = {"shaft_wall": 1, "cab_glass": 2, "shaft_glass": 2}
    for name, _, rough, shine in PAINTS.values():
        made = model.materials[model.material_named(name)]
        paint = made["pbrMetallicRoughness"]
        specular = made.get("extensions", {}).get("KHR_materials_specular", {}).get("specularColorFactor", (1, 1, 1))
        report.near(f"{name}: roughness", paint.get("roughnessFactor", 1), rough, 0.001)
        report.near(f"{name}: metallic", paint.get("metallicFactor", 1), 0, 0)
        report.near(f"{name}: reflection", specular[0], shine, 0.01)
        report.near(f"{name}: images", ("baseColorTexture" in paint) + ("emissiveTexture" in made), pictures.get(name, 0), 0)
    lit = [m["name"] for m in model.materials if max(m.get("emissiveFactor", (0, 0, 0))) > 0 and "emissiveTexture" not in m]
    report.near(f"materials that give light by factor: {lit}", len(lit), 0, 0)


def measure_colour(report, look, probe):
    """The colours as they stand in the file, and gate 19."""
    tone = lambda key: textures.rgb(PAINTS[key][1] if key in PAINTS else key)
    ramp = lambda z: tone("glass") + (tone(GLASS_HEAD) - tone("glass")) * (z - SILL[0]) / (HEAD[0] - SILL[0])
    above = lambda u, v: probe.hit((u, v, 90), (0, 0, -1))
    for name, hit, wanted in (
        ("black band", on_wall(probe, 0, 0.8, 18.4), tone("cab")), ("dark wall", probe.hit(on_side(0, 4.7, 0.8, 14.6), -facing(0)[0]), tone("cab")),
        ("corner slot", probe.hit(corner_way(0) * 9 + [0, 0, 8], -corner_way(0)), tone("dark")),
        ("cab glass at 16.0 m", on_wall(probe, 0, 0.8, 16.0), ramp(16.0)), ("cab glass at 17.6 m", on_wall(probe, 0, 0.8, 17.6), ramp(17.6)),
        ("roof", above(*on_side(0, 2.6, 0.5, 0)[:2]), tone("matt")), ("deck", above(*on_side(0, 4.4, 0.8, 0)[:2]), tone(DECK_PAINT)),
        ("top rail", above(*on_side(0, RAIL_A, 0.8, 0)[:2]), tone("rail")),
        ("box on the deck", probe.hit(on_side(1, 4.7, 0.2, 14.5), -facing(1)[0]), tone("#676460")),
    ):  # fmt: skip
        report.at_most(f"{name}: farthest channel from the brief's colour, of 255", measure.farthest(look.base(hit), wanted), 3)
    wall = wall_colour(look, probe)
    report.at_most("wall, median: farthest channel from the paint, of 255", measure.farthest(wall, tone("wall")), 4)
    band = measure.lightness(look.base(on_wall(probe, 0, 0.8, 18.4)))
    report.at_least("black band, base colour under the wall's, L*", measure.lightness(wall) - band, 30)


def measure_night(report, look, probe):
    """Gate 18."""
    for z in (15.9, 16.8, 17.7):
        part = (z - SILL[0]) / (HEAD[0] - SILL[0])
        wanted = np.array(CAB_LIGHT[0]) * (1 - part) + np.array(CAB_LIGHT[1]) * part
        off = np.abs(look.glow(on_wall(probe, 0, 0.8, z)) / wanted - 1).max()
        report.near(f"cab glass at night at {z} m, farthest channel from the table, parts", off, 0, 0.05)
    for z in (0.05, 1.4, 2.65):
        wanted = np.array(ENTRANCE_LIGHT) * (ENTRANCE_FALL + (1 - ENTRANCE_FALL) * z / ENTRANCE_TOP)
        off = max(np.abs(look.glow(on_wall(probe, 3, s, z)) / wanted - 1).max() for s in (-1.3, -0.5, 0.5, 1.3))
        report.near(f"entrance at night at {z} m, farthest channel from the table, parts", off, 0, 0.05)
    dark = [on_wall(probe, ENTRANCE_SIDE, s, 1.4) for s in ENTRANCE_BARS] + [on_wall(probe, k, 0.0, 16.8) for k in range(5)]
    dark += [on_wall(probe, k, (w[0] + w[1]) / 2, (w[2] + w[3]) / 2) for k, places in WINDOWS.items() for w in places]
    dark += [on_wall(probe, k, s, 1.0) for k, (_, _, *rows) in SLOTS.items() for row in rows for s in row]
    dark += [on_wall(probe, k, left + LAMP_WIDE / 2, 4.75) for k, left in LAMP_AT.items()]
    dark += [probe.hit(corner_way(k) * 9 + [0, 0, z], -corner_way(k)) for k in range(5) for z in (4.0, 6.9, 8.0, 9.7)]
    dark += [on_wall(probe, 2, 0.8, 9.0), on_wall(probe, 0, 0.8, 18.4)]
    report.near("light of bars, slots, windows, lamps, walls and band", max(look.glow(h).max() for h in dark), 0, 0)


def pixel(view, point):
    """Where a place falls in a solved photo, in pixels from its left and its top. The view is one of views.photo's."""
    (wide, high), yaw, pitch, roll = view["size"], *(math.radians(view[k]) for k in ("yaw", "pitch", "roll"))
    ahead = np.array([math.cos(pitch) * math.cos(yaw), math.cos(pitch) * math.sin(yaw), math.sin(pitch)])
    right = normalised(np.cross(ahead, [0, 0, 1]))
    up = np.cross(right, ahead)
    right, up = right * math.cos(roll) + up * math.sin(roll), up * math.cos(roll) - right * math.sin(roll)
    way = np.asarray(point, float) - view["eye"]
    focal, (over, under) = wide / 2 / math.tan(math.radians(view["view"]) / 2), view.get("shift", (0, 0))
    return np.array([wide / 2 + focal * (way @ right) / (way @ ahead) - over * wide, high / 2 - focal * (way @ up) / (way @ ahead) + under * wide])


def measure_photos(report, model):
    """Gate 20: the solved cameras put the corners of roof and sill, as the file has them, on the photos' own pixels."""
    for name, view, k, z, wanted, most in (
        ("film of 2026, roof corner at 346.6", FILM, 1, 19.0, (179, 80), 3), ("film of 2026, roof corner at 58.6", FILM, 0, 19.0, (138, 88), 3),
        ("film of 2026, roof corner at 130.6", FILM, 4, 19.0, (109, 86), 3), ("photo of 1965, roof corner at 202.6", PHOTO, 3, 19.0, (297, 173), 4),
        ("photo of 1965, roof corner at 130.6", PHOTO, 4, 19.0, (859, 154), 4),
        ("photo of 1965, roof corner at 274.6", PHOTO, 2, 19.0, (218, 488), 4),
        ("photo of 1965, roof corner at 58.6", PHOTO, 0, 19.0, (958, 466), 4),
        ("photo of 1965, sill corner at 202.6", PHOTO, 3, 15.8, (364, 503), 4),
        ("photo of 1965, sill corner at 130.6", PHOTO, 4, 15.8, (800, 490), 4),
    ):  # fmt: skip
        points = model.corners[model.material == model.material_named("cab_glass" if z == SILL[0] else "matt_top")].reshape(-1, 3)
        level = points[np.abs(points[:, 2] - z) < 0.01]
        corner = level[(level @ corner_way(k)).argmax()]
        report.at_most(f"{name}, pixels from its place", math.dist(pixel(view, corner) / view.get("times", 1), wanted), most)


LEVELS_LEFT = ()  # level faces hidden within 0.6 m behind an outer wall that stay: none


def measure_tower(path, out):
    model = glb.Glb(path)
    report, probe, look = measure.Report(), measure.Probe(model), measure.Look(model)
    measure.standard(report, model, 60_000, side=1024, images=3, materials=10)
    report.near("images", len(model.images), 3, 0)
    report.near("materials", len(model.materials), 10, 0)
    measure_shape(report, model, probe)
    measure_corners(report, probe)
    measure_deck(report, probe)
    measure_cab(report, probe)
    measure_bars(report, model, probe)
    measure_view(report, model, probe)
    measure_fittings(report, model, probe)
    measure_added(report, probe)
    measure_levels(report, model)
    measure.hidden_levels(report, model, LEVELS_LEFT)
    measure_paint(report, model)
    measure_colour(report, look, probe)
    measure_tones(report, look, probe)
    measure_night(report, look, probe)
    measure_photos(report, model)
    report.write(out)
    return report


# ================================================================ stills
def bearing(b):
    return views.turn_of(b, AXIS)


NOON, AFTERNOON, DUSK = (bearing(180), 45), (bearing(235), 35), (bearing(240), 5)
TIMES = 4  # the film shows the tower small: its view is drawn so many times larger
FILM = {
    **views.photo((284.21, -119.85, 68.24), 157.27, -10.83, -7.14, 2251 * TIMES, (300 * TIMES, 300 * TIMES)),
    "overcast": True,
    "times": TIMES,
}
PHOTO = {**views.photo((-23.97, -17.83, 0.40), 37.79, 0.52, -0.62, 2336, (1237, 2056)), "shift": (0.0529, 0.6474)}
OUTLINE = {"silhouette": True, "overcast": True}
CAB = {"eye": (0, 0, EYE), "pitch": -10, "view": 72, "size": (1600, 900), "light": NOON}
AT_300 = {"target": (0, 0, 10), "view": 12, "size": (1200, 1200)}
CLOSE = {"target": (0, 0, 9), "view": 50, "size": (1200, 1200), "light": AFTERNOON}
VIEWS = {
    "6_film": FILM,
    "0_outline_film": {**FILM, "silhouette": True},
    "7_photo_1965": {**PHOTO, "light": (bearing(140), 40)},
    "0_outline_1965": {**PHOTO, **OUTLINE},
    "8_day_300_330": {"at": (330, 300, 5), **AT_300, "light": (bearing(290), 30)},
    "8_day_300_240": {"at": (240, 300, 5), **AT_300, "light": AFTERNOON},
    "9_night_300_330": {"at": (330, 300, 5), **AT_300, "night": True},
    "9_night_300_165": {"at": (165, 300, 5), **AT_300, "night": True},
    "9_night_1km_25": {"at": (25, 1000, 40), "target": (0, 0, 10), "view": 6, "size": (1200, 900), "night": True},
    "10_close_340": {"at": (340, 35, 12), **CLOSE, "light": (bearing(300), 30)},
    "10_close_120": {"at": (120, 35, 12), **CLOSE, "light": (bearing(140), 40)},
    "10_close_165": {"at": (165, 30, 6), **CLOSE, "target": (0, 0, 8), "light": NOON},
    "10_cab_320": {"at": (320, 20, 18), "target": (0, 0, 16), "view": 45, "size": (1400, 1000), "light": (bearing(280), 30)},
    "11_plan": {"eye": (0, 0, 300), "yaw": bearing(0), "pitch": -90, "flat": 30, "size": (1200, 1200), "light": NOON},
    "12_across_3": {"at": (3, 1700, 10), "target": (0, 0, 11), "view": 2.2, "size": (1200, 900), **OUTLINE},
    "12_across_60": {"at": (60, 1700, 10), "target": (0, 0, 11), "view": 2.2, "size": (1200, 900), **OUTLINE},
    "c_ground_30": {"at": (15, 16, 5), "target": (4.5, 0, 2.6), "view": 60, "size": (1400, 1000), "light": (bearing(60), 35)},
    "c_ground_95": {"at": (95, 16, 5), "target": (0, -4, 3), "view": 60, "size": (1400, 1000), "light": (bearing(60), 35)},
    "c_ground_166": {"at": (160, 15, 3), "target": (-4, -3, 2.8), "view": 60, "size": (1400, 1000), "light": NOON},
    "c_ground_310": {"at": (320, 16, 5), "target": (0, 4.5, 3), "view": 60, "size": (1400, 1000), "light": (bearing(300), 30)},
    "c_deck": {"at": (60, 8.5, 16.5), "target": (3.2, -2.0, 14.0), "view": 60, "size": (1400, 1000), "light": (bearing(60), 40)},
    "c_under_deck": {"at": (200, 9, 9), "target": (-3, -3.5, 13.4), "view": 60, "size": (1400, 1000), "light": (bearing(200), 30)},
    "c_roof": {"at": (150, 12, 25), "target": (0, 0, 19), "view": 60, "size": (1400, 1000), "light": NOON},
    "c_cab_down": {**CAB, "yaw": bearing(328.6), "pitch": -50, "view": 90},
    "c_cab_up": {**CAB, "yaw": bearing(328.6), "pitch": 20, "view": 90},
}  # fmt: skip
for still, turn in zip("12345", (328.6, 40.6, 112.6, 184.6, 256.6)):
    VIEWS[f"{still}_cab_{turn:.0f}"] = {**CAB, "yaw": bearing(turn)}
for still, turn in zip("12", (328.6, 40.6)):
    VIEWS[f"{still}_dusk_{turn:.0f}"] = {**CAB, "yaw": bearing(turn), "light": DUSK}
    VIEWS[f"{still}_night_{turn:.0f}"] = {**CAB, "yaw": bearing(turn), "night": True}


def render(path, out, wanted):
    views.clear_scene()
    views.load(path)
    land = views.ground()
    views.settings()
    for name in VIEWS if "all" in wanted else [v for v in VIEWS if any(v.startswith(w) for w in wanted)]:
        view = dict(VIEWS[name])
        if "at" in view:
            view["eye"] = views.at(*view["at"], AXIS)
        land.hide_render = bool(view.get("silhouette"))  # the outline is judged alone
        views.still(out / f"{name}.png", view, NOON)


# ================================================================ the mod folder
ENTRY = {
    "id": "tower",
    "role": "tower",
    "modelFile": "tower.glb",
    "scale": 1,
    "position": {"lat": LATITUDE, "lon": LONGITUDE, "height": 0, "rotation": AXIS},
    "replaces": REPLACES,
}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--install", action="store_true")
    parser.add_argument("--views", default="")
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLB already in --out")
    parser.add_argument("--draft", action="store_true", help="end well though a measure fails, so that a builder sends the files back")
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
        manifest.install(REPO / "scenery" / "KAPC", "KAPC", path, ENTRY, removes=REMOVES, cameraPosition=CAMERA)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
