"""KSFO United arches: the pair of shallow arched hangars of United's maintenance base, joined by a low gabled middle.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    blender --background --factory-startup --python-exit-code 1 --python scripts/scenery/ksfo/united_arches.py -- --out .tmp/scenery/ksfo

    --out DIR      where the GLB, united_arches_measures.json and any stills go
    --install      also copy the GLB into the mod folder and put its entry in manifest.json
    --views a,b    also render these stills, or "all"; every still whose name begins so
    --draft        do not fail the run when a measure fails, so that a builder sends the files back
    --no-build     measure and render the GLB already in --out
    --break NAME   build one known fault, to look at it
    --prove        build every known fault in turn, and see the gate named beside it fail

The parts are closed shapes: two arches with their gable walls, four fronts (hood, leaves, corner walls, tail door), the gabled middle with the low
strips and boxes beside it, an annex behind, a shed before, two boxes on the roofs, and twelve lamps. Dark gaps and lenses are flush cells.

Its four images are drawn here: upright sheets in the walls' colour and as relief, soft clouds for the plain roofs, and the bands of the arches.
At night only the lenses of the lamps give light.

Axes: metres, Z up, the origin between the arches at ground level. +X (u) points to compass bearing 156.8, toward the tower, and +Y (v) to 66.8,
away from the front.

Sources in the comments: "brief" is docs/modelling/briefs/ksfo-united-hangars.md, "Arched pair". L is lidar, M measured in films through solved
cameras, N the NAIP aerial photos, S settled in the brief without a source, "chosen" a choice made here.
"""

import argparse
import math
import sys
from itertools import count, pairwise
from pathlib import Path
from typing import NamedTuple

import numpy as np

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, measure, shell, textures, views
from common.mesh import normalised, to_object

# ---------------------------------------------------------------- where it stands
AXIS = 156.8  # bearing of +X (L)
LATITUDE, LONGITUDE = 37.6341491, -122.3934491  # brief
SKIRT = -5.0  # brief
FOOT_STEP = 0.025  # between the feet of the shapes, so that no two hidden undersides lie in one plane (chosen)
SUNK, APART = 0.03, 0.02  # how far a roof goes on inside a higher wall (brief); between two walls that would lie in one plane (look guide)


# ---------------------------------------------------------------- what the two arches do not share
class Door(NamedTuple):
    """A tail door: its sides along u, its top and its paint."""

    u: tuple
    top: float
    paint: str = "arch_cream"


class Arch(NamedTuple):
    """One arch. Halves are its north-west and its south-east one."""

    middle: float
    inner: float  # u of the arc's foot at the low strip
    hood: tuple  # u from and to
    roof: str
    tones: tuple  # of the halves
    front: Door
    back: Door
    gap: tuple  # u of the dark gap between the leaves of the front


# The tone of its north-west half is set in the app, against 0.58 to 0.66 of the other half in two frames.
FAR = Arch(  # arch 1: L; tones F; gap M
    -38.6, -10.4, (-68.8, -8.3), "arch_tan", (0.632, 0.87), Door((-41.0, -36.7), 14.30), Door((-45.2, -31.8), 14.45), (-38.0, -36.3)
)
NEAR = Arch(  # arch 2, the one toward the tower
    38.6, 10.8, (8.4, 68.7), "arch_pale", (0.87, 0.87), Door((32.5, 44.8), 14.35, "panel_grey"), Door((35.5, 41.2), 14.50), (35.2, 38.1)
)
ARCHES = (FAR, NEAR)
STRIPED = ((NEAR.middle, 0),)  # the halves with dark stripes: the arch's middle, and 0 for its north-west half (M)

# ---------------------------------------------------------------- arches (L)
RADIUS, ARC_LOW, OUTER, PIECES = 39.70, -24.40, 67.75, (14, 13)  # the arc's radius and the height of its centre; |u| of its outer foot; brief
CROWN, CROWN_LINE = 15.30, 0.50  # L; width of the pale line along the crown (L, N, M)
ROUND = True  # arcs of a circle; the fault "ellipse" turns it off
GABLE_V, ROOF_V, EDGE_DEEP = 30.40, 30.55, 0.40  # |v|, L; how far down the roof's edge slants back to the gable (chosen)

# ---------------------------------------------------------------- fronts: |v| and height
HOOD_V, HOOD_Z, HOOD_FOOT = (30.40, 32.25), (8.50, 7.90), 7.20  # L; the last one M, 0.3 m
LEAF_V, LEAF_TOP = 31.40, 7.0  # L
CORNER_V, CORNER_WIDE = 31.75, 7.3  # L
DOOR_V, DOOR_FALL = 31.20, 0.20  # L; how far a tail door's top falls inward (brief)
BACK_V = GABLE_V - SUNK  # the back of a front, just inside the gable wall
SHADE, SHADE_FADE = 0.80, 1.5  # the darkening under a hood, and how far down it reaches (brief)
STEP_TONE = 0.80  # of the upright faces between two depths, lit as the front they stand in (chosen: the films show next to nothing there)

# ---------------------------------------------------------------- between the arches (L)
MIDDLE_U, MIDDLE_V, MIDDLE_EAVES, MIDDLE_RIDGE = (-6.0, 6.55), 30.80, (6.45, 6.40), (0.25, 8.33)
FAR_STRIP, NEAR_STRIP = ((-10.4, 3.54), (-6.0, 3.68)), ((6.55, 3.80), (10.8, 3.97))  # u and height at both sides
FLAT_U, FLAT_FALL = -8.85, 0.03  # the boxes over the far strip begin here; their fall a metre toward the far end (chosen, as the strips have it)
FLATS = ((-MIDDLE_V, -24.4, 5.50), (24.1, 27.0, 5.50), (27.0, MIDDLE_V, 7.05))  # v from and to, height
# From the runways the strips lie edge-on behind the fronts, and their ends would show through them as dashes 10 pixels long. Over their last
# 12 m they rise toward the front and the back, more steeply than an eye 10 m up looks down from 1 km (chosen; the lidar has them level).
END_FROM, END_RISE = 18.4, 0.012
ARCH_SUNK = 0.22  # how far a strip goes on under the arc, which climbs at 45 degrees there: the raised ends stay under it too (chosen)
ANNEX_U, ANNEX_V, ANNEX_Z = (-8.6, 8.7), (30.6, 34.8), (4.15, 4.05)
SHED_U, SHED_V, SHED_Z = (3.8, 11.4), (-37.2, -30.8), (3.00, 4.60)
# u, v and top (L; the hatch L, N). The plant begins at u 6.6 there; it stands against the middle's wall, so that no slit is left.
PLANT, HATCH = ((MIDDLE_U[1] - SUNK, 9.5), (17.0, 24.5), 5.50), ((-39.4, -37.8), (19.4, 24.4), 15.65)
HATCH_TONE, ROOT, TOP_FALL = 0.6, 0.30, 0.05  # brief: how far a lamp's arm goes on inside a hood, and how far a top falls away from the tower

# ---------------------------------------------------------------- lamps: u, v and top (L), and the way they face
LAMPS = (
    *((u, -32.4, 10.1, (0, -1)) for u in (-67.9, -9.3, 9.2, 68.0)),
    *((u, 32.4, 10.1, (0, 1)) for u in (-62.3, -15.0)),  # the brief has 32.6, where no arm on the hood reaches them; their returns lie round 32.4
    (68.3, 31.6, 9.45, (0, 1)),  # the brief has 10.1; its eight returns end at 9.5
    (68.4, -30.4, 10.1, (1, 0)),
    *((u, v, 9.4, (1 if u > 0 else -1, 0)) for u in (-69.0, 69.2) for v in (12.0, -12.0)),
)
HEAD, LENS_WIDE, ARM = (0.8, 0.5, 0.3), 0.7, 0.15  # wide, deep and high; the lens on its outward face, 0.25 high; the arm's thickness (brief)
ARM_V = (GABLE_V + 0.07, HOOD_V[1] - 0.10)  # |v| between which an arm stands on a hood (chosen)
# A post beside an arch is an upright line before its roof, so it wears the roof's paint and takes its light: outward and up, as the arc at h 6.
POST_LIGHT = (0.64, 0.77)
LAMP_GLOW = (0.32, 0.34, 0.36)  # the lamps' level at night, for the owner to judge (brief)

# ---------------------------------------------------------------- materials (brief): colour, roughness
PAINTS = {
    "arch_cream": ("#D6D3C4", 0.65),
    "arch_tan": ("#C7BDA2", 0.90),
    "arch_pale": ("#CCC9B7", 0.90),
    "middle_white": ("#CDCCC5", 0.90),
    "panel_grey": ("#B7B7B2", 0.60),
    "plant_grey": ("#ADACA8", 0.60),
    "dark_gap": ("#3A3C3E", 0.90),
    "lamp_lens": ("#6F7376", 0.40),
}
# Tops need roughness 0.90, which a paint for walls has not. They wear the roof's paint in a tint: of the cream, which is lighter than it, as near
# as a tone of 1 allows, and of the plant's grey exactly. The paint is as light as the hoods need beside the gables in the films; the low roofs
# between the arches wear it at ROOF_TONE, a warm pale grey: plain, the sky makes them blue.
CREAM_TOP, GREY_TOP, ROOF_TONE = (1.0, 0.985, 0.90), (0.685, 0.683, 0.701), (1.0, 0.963, 0.896)

# ---------------------------------------------------------------- images: pixels, metres (brief, "Images")
IMAGE = 512
SHEET_TILE, SHEETS, JOINT_WIDE, JOINT_TONE, JOINT_SLOPE = 4.8, (1.0, 0.988, 0.995, 0.99), 0.04, 0.94, 0.15  # the tones up to 0.4 L* apart
CLOUD_TILE, CLOUDS, CLOUD_DEEP = 9.6, (0.5, 3.0), 0.05  # size of the clouds; 0.05 of the light is 2 L*
BAND_STEP, LINE_AT, LINE_WIDE, LINE_PALE = 5.40, -29.3, 1.40, 1.12  # N; the last two N and M: 3 to 6 L* along v
CROWN_TONE = 0.916  # the crown's line, on a pale line of the picture (chosen: a little lighter than the sheet beside it)
STRIPE_WIDE, STRIPE_TONE, STRIPE_SOFT = 2.8, 0.55, 0.3  # M; S; M
# In all three frames the stripes end 4 to 5 m before the crown, and a plain band darker than the other half lies between (M; brief: up to the crown).
STRIPES_END, BESIDE_TONE = 4.3, 0.75
PLAIN_ROW, STRIPED_ROW = 0.25, 0.75  # the middles of the two halves of the picture
SHEET_SPOT = (0.125, 0.5)  # the middle of the first sheet, where the relief is flat and the tone full


# ================================================================ looks and heights
def on_wall(p, centre, axis):
    return p[axis] / SHEET_TILE, p[2] / SHEET_TILE


def on_roof(p, centre, axis):
    return p[0] / CLOUD_TILE, p[1] / CLOUD_TILE


def on_spot(p, centre, axis):
    """For small faces, without joints."""
    return SHEET_SPOT


def paint(name, tone=1.0, uv=on_wall, cuts=()):
    """What a face looks like, as common/shell.py takes it."""
    return name, tone if callable(tone) else lambda p: tone, False, uv, cuts


WALL, STEP, ROOF = paint("arch_cream"), paint("arch_cream", STEP_TONE, on_spot), paint("middle_white", ROOF_TONE, on_roof)
HOOD, DARK = paint("middle_white", CREAM_TOP, on_roof), paint("dark_gap")


def under_hood(head):
    """The cream of a wall whose head is in the shade of the hood."""
    shade = lambda p: 1 - (1 - SHADE) * min(max((p[2] - head) / SHADE_FADE + 1, 0), 1)
    return paint("arch_cream", shade, cuts=((2, head - SHADE_FADE),))


def bands(arch, u):
    """The look of an arch's roof at u. The picture runs along v and is held on the middle of a row, so that nothing mixes."""
    half, plain = int(u > arch.middle), abs(u - arch.middle) < STRIPES_END
    striped = (arch.middle, half) in STRIPED
    row = STRIPED_ROW if striped and not plain else PLAIN_ROW
    # The picture's sheet is as much darker than its lines as they are paler than it, so the tone makes up for it.
    tone = arch.tones[half] * LINE_PALE * (BESIDE_TONE if striped and plain else 1)
    return paint(arch.roof, tone, lambda p, *_: ((p[1] - LINE_AT) / BAND_STEP, row))


def crown_look(arch):
    return paint(arch.roof, CROWN_TONE, lambda *_: (0.0, PLAIN_ROW))  # on a pale line of the picture, whose light is 1


def arc(arch, more=()):
    """The points of an arch's roof, u and height, from north-west to south-east. The crown's line is a piece of its own. more are further u."""
    ends = sorted((math.copysign(OUTER, arch.middle), arch.inner))
    near, (first, last) = CROWN_LINE / 2, (end - arch.middle for end in ends)
    left, right = PIECES if -first > last else PIECES[::-1]
    turn = lambda x: math.asin(x / RADIUS)
    turns = [*np.linspace(turn(first), turn(-near), left + 1), *np.linspace(turn(near), turn(last), right + 1)]
    turns = sorted([*turns, *(turn(u - arch.middle) for u in more)])
    line = [(arch.middle + RADIUS * math.sin(t), ARC_LOW + RADIUS * math.cos(t)) for t in turns]
    if ROUND:
        return line
    wide, foot = max(-first, last), min(z for _, z in line)
    return [(u, foot + (CROWN - foot) * math.sqrt(max(0.0, 1 - ((u - arch.middle) / wide) ** 2))) for u, _ in line]


def hood_top(b):
    """Height of a hood's top at |v|."""
    return HOOD_Z[0] + (HOOD_Z[1] - HOOD_Z[0]) * (b - HOOD_V[0]) / (HOOD_V[1] - HOOD_V[0])


def soffit(b):
    """Height of a hood's underside, which climbs outward from the head of the leaves."""
    return LEAF_TOP + (HOOD_FOOT - LEAF_TOP) * (b - LEAF_V) / (HOOD_V[1] - LEAF_V)


def new_shell(name):
    return shell.Shell(name, lambda u: 0.0)


def relit(solid, light):
    """Gives triangles the direction they are lit from. light(points, normal, material) returns three, one for all, or None to leave it."""
    for k, (ids, material, uvs, normals, shades) in enumerate(solid.triangles):
        found = light(np.array([solid.points[i] for i in ids]), np.asarray(normals[0]), material)
        if found is not None:
            solid.triangles[k] = (ids, material, uvs, list(normalised(np.broadcast_to(found, (3, 3)))), shades)
    return solid


# ================================================================ arches
def add_roof(body, arch, line, hatch):
    """An arch's roof along its line, with a hole for the hatch, and its edges over both gables."""
    crown = next(k for k, ((u0, _), (u1, _)) in enumerate(pairwise(line)) if u0 < arch.middle < u1)
    for k, ((u0, z0), (u1, z1)) in enumerate(pairwise(line)):
        middle = (u0 + u1) / 2
        look = crown_look(arch) if k == crown else bands(arch, middle)
        open_here = hatch and hatch[0][0] < middle < hatch[0][1]
        for v0, v1 in ((-ROOF_V, hatch[1][0]), (hatch[1][1], ROOF_V)) if open_here else ((-ROOF_V, ROOF_V),):
            body.add([(u0, v0, z0), (u1, v0, z1), (u1, v1, z1), (u0, v1, z0)], look, (0, 0, 1))
        for way in (-1, 1):
            edge = [(u0, way * GABLE_V, z0 - EDGE_DEEP), (u1, way * GABLE_V, z1 - EDGE_DEEP), (u1, way * ROOF_V, z1), (u0, way * ROOF_V, z0)]
            body.add(edge, WALL, (0, way, -0.2))


def build_arch(arch, foot):
    """One arch: its roof, both gables down into the ground, and the upright walls at the feet of the arc. The hatch is a part of arch 1's roof,
    so that no roof lies hidden under it."""
    hatch = HATCH if arch.middle * HATCH[0][0] > 0 else None
    ends = [middle + (STRIPES_END if half else -STRIPES_END) for middle, half in STRIPED if middle == arch.middle]
    body, line = new_shell("arch"), arc(arch, (*ends, *(hatch[0] if hatch else ())))
    add_roof(body, arch, line, hatch)
    for way in (-1, 1):
        head = [(u, way * GABLE_V, z - EDGE_DEEP) for u, z in line]
        body.add([(line[0][0], way * GABLE_V, foot), *head, (line[-1][0], way * GABLE_V, foot)], WALL, (0, way, 0))
    for (u, z), out in ((line[0], -1), (line[-1], 1)):
        half = [(u, GABLE_V, foot), (u, GABLE_V, z - EDGE_DEEP), (u, ROOF_V, z)]
        body.add([*half, *((a, -b, c) for a, b, c in half[::-1])], WALL, (out, 0, 0))
    body.add([(u, b, foot) for u, b in shell.rectangle((line[0][0], line[-1][0]), (-GABLE_V, GABLE_V))], WALL, (0, 0, -1))
    if hatch:
        add_hatch(body, [p for p in line if hatch[0][0] - 1e-4 < p[0] < hatch[0][1] + 1e-4])

    def light(points, normal, material):
        if material == arch.roof:
            return points * [1, 0, 1] - [arch.middle, 0, ARC_LOW]
        # The roof's edge is lit as the gable under it, so that no rim shows (brief).
        return [0, np.sign(normal[1]), 0] + 0.05 * normal if 0.1 < abs(normal[2]) < 0.9 else None

    return relit(body.solid(), light)


def box_top(u, top):
    """The height of a box's top, which falls away from the tower over its width in u."""
    return lambda a, *_: top - TOP_FALL * (u[1] - a) / (u[1] - u[0])


def add_hatch(body, line):
    """The box on the crown. line is the roof's section under it."""
    u, v, top = HATCH
    high, side, lid = box_top(u, top), paint("plant_grey", HATCH_TONE), paint("middle_white", tuple(HATCH_TONE * c for c in GREY_TOP), on_roof)
    for b, way in zip(v, (-1, 1)):
        body.add([*((a, b, z) for a, z in line), (u[1], b, high(u[1])), (u[0], b, high(u[0]))], side, (0, way, 0))
    for (a, z), way in ((line[0], -1), (line[-1], 1)):
        body.add([(a, v[0], z), (a, v[1], z), (a, v[1], high(a)), (a, v[0], high(a))], side, (way, 0, 0))
    body.add([(a, b, high(a)) for a, b in shell.rectangle(u, v)], lid, (0, 0, 1))


# ================================================================ fronts: hood, leaves, corner walls and tail door
class Front:
    """One front of one arch from the hood's top down into the ground. way is -1 for the front and 1 for the back."""

    def __init__(self, arch, way, foot):
        self.body, self.way, self.foot, self.ends = new_shell("front"), way, foot, arch.hood
        self.door = arch.front if way < 0 else arch.back
        self.cells = ((*arch.gap, -99, 99, DARK),) if way < 0 else ()
        (u0, u1), (d0, d1) = arch.hood, self.door.u
        self.hood(u0, d0)
        self.hood(d1, u1)
        self.corners = u0 + CORNER_WIDE, u1 - CORNER_WIDE
        c0, c1 = self.corners
        for a, b, deep in ((u0, c0, CORNER_V), (c0, d0, LEAF_V), (d1, c1, LEAF_V), (c1, u1, CORNER_V)):
            self.under(a, b, deep)
        self.steps()
        self.tail_door()
        self.close()

    def add(self, corners, look, out):
        """Corners are u, |v| and height, and so is the outward direction."""
        self.body.add([(u, self.way * b, z) for u, b, z in corners], look, (out[0], self.way * out[1], out[2]))

    def upright(self, u, b, heights, look, cells=()):
        """A wall that faces outward, between two u at one |v|."""
        ends, (low, high) = [(a, self.way * b) for a in u], heights
        shell.wall(self.body, ends, ((low, low), (high, high)), (0, self.way, 0), (cells, look))

    def hood(self, a, b):
        """The hood's top and its fascia over a stretch of the front."""
        (_, edge), back = HOOD_V, BACK_V
        self.add([(a, back, hood_top(back)), (b, back, hood_top(back)), (b, edge, HOOD_Z[1]), (a, edge, HOOD_Z[1])], HOOD, (0, 0, 1))
        self.upright((a, b), edge, (HOOD_FOOT, HOOD_Z[1]), WALL)

    def under(self, a, b, deep):
        """The wall or the leaves under the hood, and the dark underside over them."""
        head, edge = soffit(deep), HOOD_V[1]
        self.upright((a, b), deep, (self.foot, head), under_hood(head), self.cells)
        self.add([(a, deep, head), (b, deep, head), (b, edge, HOOD_FOOT), (a, edge, HOOD_FOOT)], DARK, (0, 0, -1))
        self.floor(a, b, deep)

    def floor(self, a, b, deep):
        self.add([(u, v, self.foot) for u, v in shell.rectangle((a, b), (BACK_V, deep))], WALL, (0, 0, -1))

    def steps(self):
        """The jambs where the corner walls stand out from the leaves."""
        for u, out in zip(self.corners, (1, -1)):
            jamb = [(u, LEAF_V, self.foot), (u, CORNER_V, self.foot), (u, CORNER_V, soffit(CORNER_V)), (u, LEAF_V, LEAF_TOP)]
            self.add(jamb, STEP, (out, 0, 0))

    def tail_door(self):
        """The hood is cut out over the tail door's width. An upright panel stands in the gap, over the leaves."""
        u, high = self.door.u, self.door.top
        look, back = paint(self.door.paint), (BACK_V, high - DOOR_FALL)
        self.upright(u, LEAF_V, (self.foot, LEAF_TOP), WALL, self.cells)
        self.floor(*u, LEAF_V)
        self.add([(u[0], LEAF_V, LEAF_TOP), (u[1], LEAF_V, LEAF_TOP), (u[1], DOOR_V, HOOD_FOOT), (u[0], DOOR_V, HOOD_FOOT)], WALL, (0, 0.5, 1))
        self.upright(u, DOOR_V, (HOOD_FOOT, high), look)
        self.add([(u[0], DOOR_V, high), (u[1], DOOR_V, high), (u[1], *back), (u[0], *back)], look, (0, 0, 1))
        side = paint(self.door.paint, STEP_TONE, on_spot)
        for a, out in zip(u, (-1, 1)):
            self.add([(a, BACK_V, hood_top(BACK_V)), (a, DOOR_V, hood_top(DOOR_V)), (a, DOOR_V, high), (a, *back)], side, (out, 0, 0))
            (_, edge), top = HOOD_V, HOOD_Z[1]
            cut = [(DOOR_V, HOOD_FOOT), (LEAF_V, LEAF_TOP), (edge, HOOD_FOOT), (edge, top), (DOOR_V, hood_top(DOOR_V))]
            self.add([(a, *p) for p in cut], STEP, (-out, 0, 0))

    def close(self):
        """The back, in the gable wall or behind the arc's low ends, and the two ends of the hood."""
        (d0, d1), low = self.door.u, hood_top(BACK_V)
        for a, b, high in ((self.ends[0], d0, low), (d0, d1, self.door.top - DOOR_FALL), (d1, self.ends[1], low)):
            shell.wall(self.body, [(u, self.way * BACK_V) for u in (a, b)], ((self.foot,) * 2, (high,) * 2), (0, -self.way, 0), ((), WALL))
        section = [(BACK_V, self.foot), (CORNER_V, self.foot), (CORNER_V, soffit(CORNER_V)), (HOOD_V[1], HOOD_FOOT), (HOOD_V[1], HOOD_Z[1])]
        for u, out in zip(self.ends, (-1, 1)):
            self.add([(u, *p) for p in (*section, (BACK_V, low))], WALL, (out, 0, 0))

    def solid(self):
        """The shape, with its steps lit as the front they stand in. A twentieth of a face's own direction stays in, so that it faces outward."""

        def light(points, normal, material):
            ledge = material == "arch_cream" and 0.5 < normal[2] < 0.9
            step = abs(normal[0]) > 0.99 and min(abs(points[0, 0] - end) for end in self.ends) > 0.01
            return [0, self.way, 0] + 0.05 * normal if ledge or step else None

        return relit(self.body.solid(), light)


# ================================================================ between, behind and before the arches
def block(name, outline, heights, looks, cells=()):
    """A closed block. heights are its foot and its top, each a number or a function of u and v; looks are of its sides, top and foot."""
    return shell.block(name, outline, *heights, looks, ground=lambda u: 0.0, cells=cells)


def along(u, line):
    """Height at u on a line given by its two ends."""
    (u0, z0), (u1, z1) = line
    return z0 + (z1 - z0) * (u - u0) / (u1 - u0)


def build_middle(foot):
    (u0, u1), (z0, z1) = MIDDLE_U, MIDDLE_EAVES
    section = [(u0, foot), (u1, foot), (u1, z1), MIDDLE_RIDGE, (u0, z0)]
    return shell.profile("middle", 1, (-MIDDLE_V, MIDDLE_V), section, [WALL, WALL, ROOF, ROOF, WALL, WALL], ground=lambda u: 0.0)


def deck(name, lines, left_out, line, foot):
    """A low roof on a grid, with walls down into the ground round it. lines are the grid's places along u and v; left_out are the cells
    without a roof, as the u and v of a place in each. line is the roof's section along u; toward both ends it rises by END_RISE."""
    body, (us, vs) = new_shell(name), lines
    out = {(int(np.searchsorted(us, u)) - 1, int(np.searchsorted(vs, v)) - 1) for u, v in left_out}
    cells = {(i, j) for i in range(len(us) - 1) for j in range(len(vs) - 1)} - out
    high = lambda u, v: along(u, line) + END_RISE * max(0.0, abs(v) - END_FROM)
    for i, j in cells:
        plan = shell.rectangle(us[i : i + 2], vs[j : j + 2])
        body.add(shell.raised(plan, high), ROOF, (0, 0, 1))
        body.add(shell.raised(plan, foot), WALL, (0, 0, -1))
        for k, (x, y) in enumerate(((0, -1), (1, 0), (0, 1), (-1, 0))):
            if (i + x, j + y) not in cells:
                a, b = plan[k], plan[(k + 1) % 4]
                shell.wall(body, (a, b), ((foot, foot), (high(*a), high(*b))), (x, y, 0), ((), WALL))
    return body.solid()


def build_strips(feet):
    """The low strips beside the middle. They end just inside the arches, the middle, the fronts and the boxes, which all go down to the ground,
    and at the ends of the hoods."""
    hood, wall, outside = (FAR.hood[1], NEAR.hood[0]), (MIDDLE_U[0] + SUNK, MIDDLE_U[1] - SUNK), GABLE_V - 0.1
    last = GABLE_V + APART  # clear of the gable wall, under which the strips go on
    lines = (FAR_STRIP[0][0] - ARCH_SUNK, FLAT_U + SUNK, wall[0]), (-last, FLATS[0][1] - SUNK, -END_FROM, END_FROM, FLATS[1][0] + SUNK, last)
    yield deck("strips", lines, [(wall[0] - 1, v) for v in (-outside, outside)], FAR_STRIP, next(feet))
    for v0, v1, high in FLATS:
        yield build_flat((v0, v1), high, (hood[0], wall[0]), next(feet))
    (_, side), (v0, v1), _ = PLANT
    side, v0, v1, end = side - SUNK, v0 + SUNK, v1 - SUNK, MIDDLE_V - APART
    lines = (wall[1], hood[1], side, NEAR_STRIP[1][0] + ARCH_SUNK), (-end, -last, -END_FROM, v0, END_FROM, v1, last, end)
    bare = [(u, v) for u in (side - 0.1, side + 0.1) for v in (-end + 0.1, end - 0.1)]  # behind the fronts
    bare += [(u, v) for u in (wall[1] + 0.1, side - 0.1) for v in (v0 + 0.1, v1 - 0.1)]  # under the plant
    yield deck("strips", lines, bare, NEAR_STRIP, next(feet))


def build_flat(v, high, reach, foot):
    """A box over the far strip. Where it reaches an outer wall it is narrower, beside the end of the hood."""
    (v0, v1), (hood, wall), end, back = v, reach, MIDDLE_V - APART, GABLE_V
    outline = [(FLAT_U, v0), (wall, v0), (wall, v1 + SUNK), (FLAT_U, v1 + SUNK)]
    if v0 == -MIDDLE_V:
        outline = [(FLAT_U, -back), (hood, -back), (hood, -end), (wall, -end), (wall, v1), (FLAT_U, v1)]
    if v1 == MIDDLE_V:  # a little wider than the box before it, which ends in it
        west, wall = FLAT_U - APART, wall + APART
        outline = [(west, v0), (wall, v0), (wall, end), (hood, end), (hood, back), (west, back)]
    return block("strips", outline, (foot, lambda u, v: high - FLAT_FALL * (MIDDLE_U[0] - u)), (WALL, ROOF, WALL))


def build_annex(foot):
    """The annex behind. Between the two hoods' ends it is as wide as the space there."""
    (u0, u1), (_, v1), inner, corner = ANNEX_U, ANNEX_V, MIDDLE_V - 0.05, CORNER_V - SUNK
    h0, h1 = FAR.hood[1] - SUNK, NEAR.hood[0] + SUNK
    outline = [(h0, inner), (h1, inner), (h1, corner), (u1, corner), (u1, v1), (u0, v1), (u0, corner), (h0, corner)]
    return block("annex and shed", outline, (foot, lambda u, v: along(v, tuple(zip(ANNEX_V, ANNEX_Z)))), (WALL, ROOF, WALL))


def build_shed(foot):
    (u0, u1), (v0, _), inner, corner, hood = SHED_U, SHED_V, 0.05 - MIDDLE_V, SUNK - CORNER_V, NEAR.hood[0] + SUNK
    outline = [(u0, v0), (u1, v0), (u1, corner), (hood, corner), (hood, inner), (u0, inner)]
    return block("annex and shed", outline, (foot, lambda u, v: along(v, tuple(zip(SHED_V, SHED_Z)))), (WALL, ROOF, WALL))


def build_plant(foot):
    """The plant beside the middle. It goes down to the ground, in a gap of the strip."""
    u, v, top = PLANT
    side = paint("plant_grey")
    return block("plant", shell.rectangle(u, v), (foot, box_top(u, top)), (side, paint("middle_white", GREY_TOP, on_roof), side))


# ================================================================ lamps
def as_the_roof(out):
    """The light of a post beside an arch, for relit. The side toward the arch and the foot keep their own: they face away from it."""
    way = np.array([POST_LIGHT[0] * out, 0, POST_LIGHT[1]])
    return lambda points, normal, material: way + 0.05 * normal if normal @ way > -0.1 else None


def build_lamp(place):
    """A floodlight and its arm. Lenses are the outward face, but for its two sides, and the underside."""
    (u, v, top, (x, y)), (wide, deep, high) = place, HEAD
    grey, lens, low = paint("plant_grey", uv=on_spot), paint("lamp_lens", uv=on_spot), top - high
    half = (deep / 2, wide / 2) if x else (wide / 2, deep / 2)
    fall = lambda a, b: top - TOP_FALL * ((a - u) * x + (b - v) * y + deep / 2) / deep
    middle = v if x else u
    cell = ((x, y), middle - LENS_WIDE / 2, middle + LENS_WIDE / 2, -99, 99, lens)
    lid = paint("middle_white", GREY_TOP, on_spot)
    outline = shell.rectangle((u - half[0], u + half[0]), (v - half[1], v + half[1]))
    yield block("lamps", outline, (low, fall), (grey, lid, lens), (cell,))
    b, foot, post = v, SKIRT, abs(v) < GABLE_V - 1
    if not post:
        b = math.copysign(min(max(abs(v), ARM_V[0]), ARM_V[1]), v)
        foot = hood_top(abs(b)) - ROOT
    square = shell.rectangle((u - ARM / 2, u + ARM / 2), (b - ARM / 2, b + ARM / 2))
    # Both ends slant, so that nothing level lies hidden in the head and the hood: the top away from the tower, the foot away from the apron.
    low = lambda a, c: foot - 0.5 * abs(c) + 0.5 * abs(b)
    side = bands(NEAR if u > 0 else FAR, u) if post else grey
    arm = block("lamps", square, (low, lambda a, c: top - high / 2 - 0.3 * (u + ARM / 2 - a)), (side, side, side))
    yield relit(arm, as_the_roof(math.copysign(1, u))) if post else arm


# ================================================================ images and materials
def draw_sheets():
    """Four upright sheets of slightly different tone with a joint between them, and the joints as relief. They wrap both ways."""
    across = (np.arange(IMAGE) + 0.5) / IMAGE
    tone = np.array(SHEETS)[(across * len(SHEETS)).astype(int)]
    places = across * SHEET_TILE
    sheet = SHEET_TILE / len(SHEETS)
    near = np.abs((places + sheet / 2) % sheet - sheet / 2)  # from the nearest joint
    pixel, half = SHEET_TILE / IMAGE, JOINT_WIDE / 2
    joint = np.clip((half - near) / pixel + 0.5, 0, 1)
    relief = -JOINT_SLOPE * np.maximum(half - near, 0)
    colour = textures.to_srgb(np.tile((tone * (1 - (1 - JOINT_TONE) * joint))[None, :, None], (IMAGE, 1, 3)))
    return colour, textures.normal_map(np.tile(relief, (IMAGE, 1)), SHEET_TILE, SHEET_TILE)


def draw_clouds():
    """Soft clouds between two sizes, made of waves that fit the picture, so that it wraps both ways."""
    waves = np.fft.fftfreq(IMAGE, 1 / IMAGE)
    long = np.hypot(*np.meshgrid(waves, waves))
    low, high = CLOUD_TILE / CLOUDS[1], CLOUD_TILE / CLOUDS[0]
    kept = np.where((long >= low) & (long <= high), 1 / np.maximum(long, 1), 0)
    drawn = np.fft.ifft2(np.fft.fft2(np.random.default_rng(702).normal(size=(IMAGE, IMAGE))) * kept).real
    part = (drawn - drawn.min()) / np.ptp(drawn)
    return textures.to_srgb(np.repeat((1 - CLOUD_DEEP * (1 - part))[:, :, None], 3, axis=2))


def draw_bands():
    """One step of an arch's roof along v: the lower half of the picture plain with a pale line, the upper half with a dark stripe.

    The halves are 256 rows high, so that they stay apart until the renderer has shrunk the picture 256 times, which it does past 3 km.
    """
    places = (np.arange(IMAGE) + 0.5) * BAND_STEP / IMAGE
    from_line = np.minimum(places, BAND_STEP - places)
    pixel, sheet = BAND_STEP / IMAGE, 1 / LINE_PALE
    line = np.clip((LINE_WIDE / 2 - from_line) / pixel + 0.5, 0, 1)
    stripe = np.clip((STRIPE_WIDE / 2 - np.abs(places - BAND_STEP / 2)) / STRIPE_SOFT + 0.5, 0, 1)
    rows = [sheet + (1 - sheet) * line, sheet * (1 - (1 - STRIPE_TONE) * stripe)]
    return textures.to_srgb(np.repeat(np.repeat(np.array(rows), IMAGE // 2, axis=0)[:, :, None], 3, axis=2))


def make_materials():
    colour, relief = draw_sheets()
    sheets = {"base": textures.image("wall_sheets", colour), "normal": textures.image("wall_sheets_relief", relief, data=True)}
    step = {"base": textures.image("arch_bands", draw_bands())}
    more = {"arch_cream": sheets, "arch_tan": step, "arch_pale": step, "lamp_lens": {"glow": LAMP_GLOW}}
    more["middle_white"] = {"base": textures.image("roof_clouds", draw_clouds())}
    return {name: textures.material(name, look, rough, **more.get(name, {})) for name, (look, rough) in PAINTS.items()}


# ================================================================ putting it together
def shapes():
    feet = (SKIRT - FOOT_STEP * k for k in count())
    for arch in ARCHES:
        yield build_arch(arch, next(feet))
        for way in (-1, 1):
            yield Front(arch, way, next(feet)).solid()
    yield build_middle(next(feet))
    yield from build_strips(feet)
    yield build_annex(next(feet))
    yield build_shed(next(feet))
    yield build_plant(next(feet))
    for place in LAMPS:
        yield from build_lamp(place)


def write(path):
    views.clear_scene()
    solids, made = list(shapes()), {}
    for solid in solids:
        made[solid.name] = made.get(solid.name, 0) + len(solid.triangles)
        if max(np.max(shade) for *_, shades in solid.triangles for shade in shades) > 1 + 1e-6:
            raise ValueError(f"tone over 1 in {solid.name}: the file cannot hold it, so tone a lighter paint down instead")
    print("PARTS, triangles", made)
    glb.export([to_object("ksfo united arches", solids, make_materials())], path)


# ================================================================ measures: the brief's gates, on the file read back from disk
CAB = ((2199.6, -14.9, 64.10), (2199.6, -14.9, 63.89))  # the controller's eye, terrain flattening on and off (brief)
FOCAL = 1663  # pixels, 60 degrees across a window 1920 wide (look guide); 15 degrees allow a quarter of the angle
NEAREST, FARTHEST = 0.15, 6.0  # how far behind what hides it a face is looked at (chosen; brief)
# Places that gate 3 finds and that stay, as ranges of u, |v| and height. A copy of the app's sampling, four samples to a pixel with the depth from
# its middle, finds no mark at any of them from the cab, at 60 and 15 degrees, terrain flattening on and off, and the app's stills show none.
DASHES_LEFT = (
    ((-46.0, 45.0), (30.3, 31.3), (14.0, 14.6)),  # the tops of the tail doors where they run into the arch
    ((-39.0, -37.7), (19.0, 25.0), (15.2, 15.4)),  # the crown behind the hatch
    ((-69.0, 69.0), (30.3, 32.3), (7.8, 8.6)),  # the hoods' tops behind a lamp's arm, a tail door or the arch
)
LEVELS_LEFT = ()  # level faces hidden close behind an outer wall that stay
LIDAR, FILM_NEAR = 0.05, 0.10  # how near a part has to be to its number: L parts, M parts (brief)
STEPS = 24  # upright faces between two depths: at two corners, two ends of the cut hood and two sides of the tail door, in four fronts
GREY = (32.5, 44.8, -31.3, -30.3, 7.1, 14.4)  # where the grey panel stands: u, v and height, from and to (brief)


class Gates:
    def __init__(self, path):
        self.model = glb.Glb(path)
        self.report, self.probe, self.look = measure.Report(), measure.Probe(self.model), measure.Look(self.model)
        self.names = np.array([m["name"] for m in self.model.materials])[self.model.material]
        p = self.model.corners
        self.normal = normalised(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]))
        self.parts = [q["triangles"] for q in measure.shells(self.model)]

    def met(self, start, way, axis):
        """Where a ray meets the model along one axis, and the material there."""
        hit = self.probe.hit(start, way)
        return (float(hit[0][axis]), hit[1]) if hit else (-999.0, None)

    def down(self, u, v):
        return self.met((u, v, 60), (0, 0, -1), 2)[0]

    def ahead(self, u, h, way=-1, start=45):
        """What a level ray meets that runs toward the front, or toward the back for way 1: |v| and material."""
        at, name = self.met((u, way * start, h), (0, -way, 0), 1)
        return abs(at), name

    def of_paint(self, name, got, wanted):
        self.report.near(f"{name}: {wanted}, found {got}", int(got == wanted), 1, 0)

    def extent(self):
        worn = {"lamp_lens", "plant_grey", "middle_white", "arch_pale", "arch_tan"}  # the last two by the posts
        lamps = np.concatenate([t for t in self.parts if set(self.names[t]) <= worn and self.is_small(t)])
        p = self.model.corners[np.setdiff1d(np.arange(len(self.names)), lamps)].reshape(-1, 3)
        for name, axis, low, high in (("u", 0, -68.8, 68.7), ("v", 1, -37.2, 34.8)):
            self.report.near(f"A1 lowest {name}, without lamps", p[:, axis].min(), low, LIDAR)
            self.report.near(f"A1 highest {name}, without lamps", p[:, axis].max(), high, LIDAR)
        self.report.near("A1 top, without lamps", p[:, 2].max(), 15.65, LIDAR)
        lows = [self.model.corners[t][:, :, 2].min() for t in self.parts]
        self.report.at_most("2 highest foot of what stands on the ground", max(z for z in lows if z < 1), SKIRT)

    def is_small(self, triangles):
        """Whether a shape is a lamp or its arm, not the plant or the hatch: they are under a metre wide."""
        return np.ptp(self.model.corners[triangles].reshape(-1, 3)[:, :2], axis=0).max() < 1

    def arcs(self):
        for middle in (-38.6, 38.6):
            off = [math.hypot(x, self.down(middle + x, 0) + 24.40) - 39.70 for x in np.linspace(-27.5, 27.5, 24)]
            self.report.near(f"A2 arch at u {middle}: farthest of 24 places from the arc", max(off, key=abs), 0, 0.03)
        for a, z in ((38.6, 15.30), (58.6, 9.89), (18.6, 9.89), (65.6, 4.70)):
            for u in (-a, a):
                self.report.near(f"A2 roof at u {u}", self.down(u, 0), z, LIDAR)

    def between(self):
        for name, u, z in (("ridge", 0.25, 8.33), ("middle", -5, 6.75), ("middle", 5, 6.88), ("strip", -8.5, 3.60), ("strip", 9, 3.90)):
            self.report.near(f"A3 {name} at u {u}", self.down(u, 0), z, LIDAR)
        for name, u, v, z in (("annex", 0, 32.7, 4.10), ("shed", 6, -34.0, 3.80), ("plant", 9.4, 20, 5.50), ("hatch", -37.9, 22, 15.65)):
            self.report.near(f"A3 {name} at u {u}, v {v}", self.down(u, v), z, LIDAR)

    def fronts(self):
        for way in (-1, 1):
            for u in (-60, -20, 20, 60):
                self.report.near(f"A4 hood at u {u}, v {way * 31.3}", self.down(u, way * 31.3), 8.21, LIDAR)
                self.report.near(f"A4 hood's fascia at u {u}, side {way}", self.ahead(u, 7.5, way)[0], 32.25, LIDAR)
        for u, b in ((-65, 31.75), (65, 31.75), (-25, 31.40), (25, 31.40)):
            for way in (-1, 1):
                self.report.near(f"A5 wall at u {u}, h 4, side {way}", self.ahead(u, 4, way)[0], b, LIDAR)
        for u in (-37.2, 36.5):
            self.of_paint(f"A5 gap at u {u}, h 4", self.ahead(u, 4)[1], "dark_gap")
        for u, b in ((-39, 31.20), (40, 31.20), (-50, 30.40), (25, 30.40)):
            self.report.near(f"A5 gable at u {u}, h 11", self.ahead(u, 11)[0], b, LIDAR)

    def panel(self):
        self.of_paint("A6 tail door at u 40, h 12, front", self.ahead(40, 12)[1], "panel_grey")
        p = self.model.corners[self.names == "panel_grey"].reshape(-1, 3)
        off = sum(((p[:, k] < low) | (p[:, k] > high)).sum() for k, (low, high) in enumerate(zip(GREY[::2], GREY[1::2])))
        self.report.near("A6 corners of panel_grey elsewhere", int(off), 0, 0)

    def stripes(self):
        """How dark each half of an arch is along v, against its own middle tone."""
        for middle in (-38.6, 38.6):
            for half, way in (("north-west", -1), ("south-east", 1)):
                places = np.arange(-29.9, 29.9, 0.05)
                hits = [self.probe.hit((middle + way * 13, v, 60), (0, 0, -1)) for v in places]
                light = np.array([self.look.base(hit).mean() for hit in hits])
                light /= np.percentile(light, 75)
                dark = np.flatnonzero(np.diff(np.concatenate([[0], light < 0.775, [0]]).astype(int)))
                runs = [light[a:b] for a, b in dark.reshape(-1, 2)]
                wanted = 11 if (middle, way) == (38.6, -1) else 0
                self.report.near(f"A7 dark bands on the {half} half of the arch at u {middle}", len(runs), wanted, 0)
                if wanted:
                    tone = max((np.median(run) for run in runs), key=lambda t: abs(t - 0.55), default=0)
                    self.report.near("A7 tone of the dark bands, the farthest", tone, 0.55, 0.03)
                    self.report.near("A7 width of the dark bands", np.mean([0.05 * len(run) for run in runs]), 2.8, 0.1)

    def counts(self):
        doors = [((-38.85, -1), (-41.2, -36.5)), ((-38.5, 1), (-45.4, -31.6)), ((38.65, -1), (32.3, 45.0)), ((38.35, 1), (35.3, 41.4))]
        stands = lambda u, way: abs(self.ahead(u, 12, way)[0] - 31.20) < LIDAR
        found = sum(stands(*middle) and not any(stands(u, middle[1]) for u in beside) for middle, beside in doors)
        self.report.near("A8 tail doors", found, 4, 0)
        for name, way, wanted in (("front", -1, 2), ("back", 1, 0)):
            dark = [self.ahead(u, 6, way)[1] == "dark_gap" for u in np.arange(-68.5, 68.5, 0.1)]
            self.report.near(f"A8 gaps in the {name}", sum(b and not a for a, b in pairwise([False, *dark])), wanted, 0)
        lenses = [t for t in self.parts if "lamp_lens" in self.names[t]]
        self.report.near("A8 lamps", len(lenses), 12, 0)
        self.steps()

    def steps(self):
        """Upright faces between two depths of a front are lit as the front they stand in."""
        p, sides = self.model.corners, np.abs(self.normal[:, 0]) > 0.99
        deep, u = np.abs(p[:, :, 1]), np.abs(p[:, :, 0]).max(1)
        found = sides & (deep.min(1) > 30.3) & (deep.max(1) < 32.3) & (deep.max(1) > 31) & (u > 8.5) & (u < 68.6)
        found &= np.isin(self.names, ("arch_cream", "panel_grey"))
        toward = self.model.normals[:, :, 1] * np.sign(p[:, :, 1])
        places = {(round(float(p[t, 0, 0]), 2), p[t, 0, 1] > 0, deep[t].max() > 31.25) for t in np.flatnonzero(found)}
        self.report.near("A8 steps, jambs and sides in the fronts", len(places), STEPS, 0)
        self.report.near("A8 triangles of them not lit as their front", int((toward[found].min(1) < 0.99).sum()), 0, 0)

    def standing(self):
        """No shape floats: each stands in the ground, or has a corner inside another shape."""
        loose = []
        for own in self.parts:
            p = self.model.corners[own].reshape(-1, 3)
            if p[:, 2].min() > -1 and not self.is_held(p, own):
                loose.append(p.mean(0).round(2).tolist())
        self.report.near("2 shapes that touch nothing", len(loose), 0, 0)
        if loose:
            self.report.note("what floats, first ten", loose[:10])

    def is_held(self, own, triangles):
        """Whether one of a shape's corners lies inside another shape, or one of another's inside it."""
        middle, mine = own.mean(0), set(triangles.tolist())
        rest = np.delete(self.model.corners, triangles, axis=0).reshape(-1, 3)
        rest = np.unique(rest[((rest > own.min(0)) & (rest < own.max(0))).all(1)], axis=0)
        return any(self.inside(p + (middle - p) * 0.02, mine, False) for p in own) or any(self.inside(p, mine, True) for p in rest)

    def inside(self, at, mine, wanted):
        """Whether a ray upward leaves a shape it never entered: the one with these triangles where wanted, else any other."""
        left = 0
        while True:
            point, normal, triangle, _ = self.probe.tree.ray_cast(at.tolist(), (0, 0, 1), 100.0)
            if point is None:
                return left > 0
            left += (1 if normal.z > 0 else -1) if (triangle in mine) == wanted else 0
            at = np.array(point) + [0, 0, 1e-4]

    def dashes(self):
        """Gate 3: upward faces whose hidden edge the app would draw through what stands before it (look guide, section 5)."""
        p, kinds, left = self.model.corners, {}, 0
        for t in np.flatnonzero((self.normal[:, 2] > 0.02) & (p[:, :, 2].max(1) > 0.05)):
            spots = edge_spots(p[t], self.normal[t])
            found = max((self.hidden(spots, self.normal[t], np.array(eye)) or (0,) for eye in CAB), key=lambda f: f[0])
            if len(found) > 1:
                kinds[self.names[t], *np.round(p[t].mean(0)).astype(int).tolist()] = found
        for key, (over, angle, behind, spot) in sorted(kinds.items()):
            self.report.note(f"3 dash from the cab {key}", [round(over, 2), round(angle, 4), round(behind, 2), spot])
            left += any(all(low <= x <= high for x, (low, high) in zip((spot[0], abs(spot[1]), spot[2]), box)) for box in DASHES_LEFT)
        self.report.near("3 upward faces that would draw dashes from the cab, but for the places left on purpose", len(kinds) - left, 0, 0)

    def hidden(self, spots, normal, eye):
        """The worst of a face's edge points close behind what hides it, at too small an angle: how far over the limit, angle, how far behind."""
        worst = None
        for spot in spots:
            way = eye - spot
            distance = np.linalg.norm(way)
            angle = math.asin(np.clip(normal @ way / distance, -1, 1))
            if angle <= 0:
                continue
            hit = self.probe.hit(eye, -way, distance + 1)
            behind = distance - np.linalg.norm(hit[0] - eye) if hit else 0
            limit = distance / (2 * FOCAL * max(behind, 1e-6))
            if NEAREST < behind < FARTHEST and angle < limit:
                worst = max(worst or (0,), (limit / angle, angle, behind, spot.round(2).tolist()))
        return worst

    def paint(self):
        materials = self.model.materials
        self.report.near("2 obstruction_light", sum(m["name"] == "obstruction_light" for m in materials), 0, 0)
        self.report.at_most("4 largest vertex colour", self.model.colours.max(), 1.0)
        self.report.near("1 materials", len(materials), 8, 0)
        for made in materials:
            found = made["pbrMetallicRoughness"]
            off = max(abs(found.get("roughnessFactor", 1) - PAINTS[made["name"]][1]), found.get("metallicFactor", 1))
            self.report.near(f"{made['name']}: farthest from the brief's roughness, and from metallic 0", off, 0, 0.001)
        glows = {m["name"]: m.get("emissiveFactor", (1, 1, 1)) for m in materials if any(m.get("emissiveFactor", ())) or "emissiveTexture" in m}
        self.report.near("5 materials that give light, beside lamp_lens", len(set(glows) - {"lamp_lens"}), 0, 0)
        self.report.at_most("5 brightest channel of the lenses", max(glows.get("lamp_lens", (0,))), 0.36 + 1e-6)

    def pictures(self):
        """Gate 4: a picture whose halves are each alike in every row, or whose tones all lie within 2 L*, holds no letter and no number."""
        self.report.near("1 images", len(self.model.images), 4, 0)
        for i, (wide, _) in enumerate(self.model.images):
            drawn = self.model.picture(i)
            rows = 255 * max(np.ptp(half, axis=0).max() for half in np.split(drawn, 2))
            light = [measure.lightness(textures.to_linear(drawn.reshape(-1, 3)[k])) for k in np.linspace(0, drawn.size // 3 - 1, 5000).astype(int)]
            plain = rows <= 1 or np.ptp(light) <= 2.1
            name = f"4 image {i}, {wide} px, is a plain pattern: rows differ by {rows:.0f} of 255, L* by {np.ptp(light):.1f}"
            self.report.near(name, int(plain), 1, 0)

    def all(self):
        for check in (self.extent, self.arcs, self.between, self.fronts, self.panel, self.stripes, self.counts):
            check()
        for check in (self.standing, self.dashes, self.paint, self.pictures):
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


def measure_arches(path, out):
    gates = Gates(path)
    measure.standard(gates.report, gates.model, 15_000, megabytes=1.5, side=512, images=4, materials=8)
    report = gates.all()
    measure.hidden_levels(report, gates.model, LEVELS_LEFT)
    report.write(out)
    return report


# Known faults, each with the constants that make it and the gate that has to fail (brief, "Proved by breaking").
SWAPPED = FAR._replace(front=FAR.front._replace(paint="panel_grey")), NEAR._replace(front=NEAR.front._replace(paint="arch_cream"))
BREAKS = {
    "ellipse": ({"ROUND": False}, "A2"),
    "stripes": ({"STRIPED": ((FAR.middle, 0),)}, "A7"),
    "panel": ({"ARCHES": SWAPPED}, "A6"),
    "glow": ({"LAMP_GLOW": (1.0, 1.0, 1.0)}, "5"),
    "steps": ({"relit": lambda solid, light: solid}, "A8"),
}


def prove(out):
    """Builds each fault of BREAKS and returns the names of those whose gate let it pass."""
    missed, path = [], out / "broken.glb"
    for name, (changes, gate) in BREAKS.items():
        kept = {key: globals()[key] for key in changes}
        globals().update(changes)
        write(path)
        globals().update(kept)
        failed = [row["measure"] for row in Gates(path).all().failed if row["measure"].split()[0] == gate]
        path.unlink()
        print(f"PROVED {'yes' if failed else 'NO'} | {name} | gate {gate} | {len(failed)} rows fail: {'; '.join(failed[:3])}")
        if not failed:
            missed.append(name)
    return missed


# ================================================================ stills
def bearing(b):
    return views.turn_of(b, AXIS)


MORNING, AFTERNOON, FILM, LOW = (bearing(122), 33), (bearing(203), 48), (bearing(232), 36.5), (bearing(259), 11)  # brief, "Light"
LARGE = ((-339.5, 17.0), (-89.0, 17.0), (-89.0, 21.3), (-98.6, 21.3), (-98.6, 118.9), (-327.6, 118.9), (-327.6, 21.3), (-339.5, 21.3))  # brief
LARGE_TOP = 35.8  # the large hangar in this frame: a plain block that is rendered beside the arches, never exported


def solved(eye, angles, focal, part, times):
    """The camera of a film frame, turned from the large hangar's frame into this one. part is the piece of the picture to draw, times larger."""
    size, (u, v, h) = (1920 * times, 1080 * times), eye
    return views.photo((u - 213.5, v + 68, h + 0.70), *angles, focal * times, size, tuple(p * times for p in part)) | {"light": FILM, "large": True}


P1 = ((644.64, -598.04, 232.54), (119.41, -30.12, -5.18), 1550.1)
P2 = ((349.64, -778.26, 274.14), (109.22, -27.01, -8.93), 1641.2)
P3 = ((-278.30, -865.75, 327.12), (89.83, -25.03, -8.45), 1612.3)


def look(eye, target, view=60, light=MORNING, size=(1920, 1080)):
    return {"eye": eye, "target": target, "view": view, "size": size, "light": light}


FRONT, BACK, CAB_LOOK = ((10, -150, 10), (0, -30, 7)), ((-20, 150, 14), (0, 30, 7)), (CAB[0], (38, 0, 7))
VIEWS = {
    **{f"01_cab_{wide}_{name}": look(*CAB_LOOK, wide, light) for wide in (60, 15) for name, light in (("morning", MORNING), ("low", LOW))},
    "03_film_p2": solved(*P2, (500, 180, 1340, 380), 2),
    "03_film_p2_close": solved(*P2, (985, 265, 1320, 372), 6),
    "04_film_p3": solved(*P3, (1180, 220, 1920, 420), 2),
    "04_film_p3_close": solved(*P3, (1745, 235, 1920, 380), 8),
    "05_film_p1": solved(*P1, (170, 60, 860, 310), 2),
    "05_film_p1_close": solved(*P1, (495, 195, 775, 315), 6),
    "10_front": look(*FRONT, light=AFTERNOON),
    "10_front_low": look(*FRONT, light=LOW),
    "10_front_night": {**look(*FRONT), "night": True},
    "11_back": look(*BACK),
    "12_plan": {"eye": (-133.5, 48, 300), "yaw": bearing(0), "pitch": -90, "flat": 450, "size": (1800, 1800), "light": MORNING, "large": True},
    "12_plan_close": {"eye": (0, 0, 300), "yaw": 90, "pitch": -90, "flat": 150, "size": (1800, 1000), "light": MORNING},
    # The joints of the parts, close (chosen).
    "j1_tail_door": look((30, -48, 17), (38, -31, 9.5), 60, FILM),
    "j2_front_corner": look((78, -46, 12), (67.5, -31, 6), 55, FILM),
    "j3_middle_front": look((-12, -52, 14), (1, -31, 5), 65, FILM),
    "j4_strips": look((-9, -46, 24), (0, -20, 5), 70, FILM),
    "j5_middle_back": look((14, 52, 16), (0, 31, 5), 65, MORNING),
    "j6_annex_end": look((-16, 44, 7), (-8.4, 32, 4), 55, MORNING),
    "j7_hood_end_behind": look((74, -16, 12), (67.5, -30.5, 6.5), 50, MORNING),
    "j8_lamp": look((70.5, -35.5, 9.0), (68, -32.0, 9.0), 55, FILM),
    "j9_hatch": look((-32, 12, 20), (-38.6, 21, 15.3), 50, MORNING),
    "j10_under_hood": look((52, -38, 1.7), (60, -31.5, 6.5), 60, AFTERNOON),
    "j11_gable_edge": look((58, -40, 13), (50, -30.4, 11.5), 45, FILM),
    "j12_plant": look((20, 12, 14), (7, 21, 4.5), 55, MORNING),
}  # fmt: skip


def render(path, out, wanted):
    views.clear_scene()
    views.load(path)
    views.settings()
    views.ground()
    large = views.block("large hangar", LARGE, LARGE_TOP)
    for name in VIEWS if "all" in wanted else [v for v in VIEWS if any(v.startswith(w) for w in wanted)]:
        large.hide_render = not VIEWS[name].get("large")
        views.still(out / f"{name}.png", VIEWS[name], MORNING)


# ================================================================ in the app
ENTRY = {
    "id": "united-arches",
    "modelFile": "united-arches.glb",
    "scale": 1,
    "position": {"lat": LATITUDE, "lon": LONGITUDE, "height": 0, "rotation": AXIS},
    "replaces": ["way/155793241"],
}
VERSION = "1.1.1"  # of the whole airport (brief)


def arguments():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--install", action="store_true")
    parser.add_argument("--views", default="")
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLB already in --out")
    parser.add_argument("--draft", action="store_true", help="end well though a measure fails, so that a builder sends the files back")
    parser.add_argument("--break", dest="broken", choices=BREAKS, help="build it wrong on purpose, to look at the fault")
    parser.add_argument("--prove", action="store_true", help="build every fault in turn, and see its gate fail")
    return parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])


def main():
    wanted = arguments()
    out = wanted.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    missed = prove(out) if wanted.prove else []
    path = out / ENTRY["modelFile"]
    if wanted.broken:
        globals().update(BREAKS[wanted.broken][0])
    if not wanted.no_build:
        write(path)
    report = measure_arches(path, out / "united_arches_measures.json")
    if wanted.views:
        render(path, out, wanted.views.split(","))
    if wanted.install:
        if report.failed or missed or wanted.broken:
            raise SystemExit("not installed: a measure failed, or it was built wrong on purpose")
        manifest.install(REPO / "scenery" / "KSFO", "KSFO", path, ENTRY, version=VERSION)
    if missed:
        raise SystemExit("gates that let a fault pass: " + ", ".join(missed))
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
