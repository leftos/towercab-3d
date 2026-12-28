"""KOAK North Field hangars: four shallow vaults in pairs round two smaller ones, with stepped sliding doors under a hood along both fronts.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    blender --background --factory-startup --python-exit-code 1 --python scripts/scenery/koak/north_field_hangar.py -- --out .tmp/scenery/koak

    --out DIR      where the GLB, north_field_hangar_measures.json and any stills go
    --install      also copy the GLB into the mod folder and put the entries of both hangars in manifest.json
    --views a,b    also render these stills, or "all"; every still whose name begins so
    --draft        do not fail the run when a measure fails, so that a builder sends the files back
    --no-build     measure and render the GLB already in --out
    --break a,b    build it wrong on purpose, to see gates fail: "leaves" puts all door leaves in one plane, "ellipse" makes the large vaults
                   half ellipses, "wedges" leaves out the slopes against dashes, "yards" roofs over the open yards, "glow" lights the windows,
                   "band" puts the red foot on the runway side, "steps" lights the door steps from their own side, "ribs" leaves them out of the paint

One model stands twice, as hangar A and as hangar B. Its parts are closed shapes: four large vaults with their rims and eaves, two small vaults,
the middle roof with its strips to both fronts, two fronts (hood, doors, walls), the annex on the runway side, two on the road side, a canopy
and eighteen lamps. Windows, louvres, red bands and the lines between doors are flush cells of the walls.

Its four images are drawn here: upright ribs as relief, the same ribs in the walls' colour, sheets of slightly different tone for roofs, and
the windows with their frames and bars. At night only the lenses of the lamps give light.

Axes: metres, Z up, the middle of the roof at ground level is the origin. +X (u) points to compass bearing 56.8, from the runway side to
Earhart Road, and +Y (v) to 326.8. The roof is a mirror image of itself in u and in v; the annexes, the red door and the louvres are not.

Sources in the comments: "brief" is docs/modelling/briefs/koak-north-field.md. L is lidar, M measured on solved photos, S settled in the brief
without a source, "chosen" a choice made here.
"""

import argparse
import math
import sys
from itertools import count, pairwise, product
from pathlib import Path
from typing import NamedTuple

import bpy
import numpy as np

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, measure, shell, textures, views
from common.mesh import normalised, to_object

# ---------------------------------------------------------------- where it stands
AXIS = 56.8  # bearing of +X (dossier, L)
HANGARS = {"a": ((37.735334, -122.216664), "way/244726085"), "b": ((37.734110, -122.215655), "way/244726086")}  # brief, "Two GLBs, three places"
VERSION = "1.3.0"  # of the airport, once both hangars stand in it (brief, "Version")
SKIRT = -5.0  # brief
FOOT_STEP = 0.025  # between the feet of the shapes, so that no two hidden undersides lie in one plane (chosen)
SUNK = 0.03  # how far a roof goes on inside a higher wall (brief)

# ---------------------------------------------------------------- large vaults: |u| and |v| (L)
VAULT_U, VAULT_V, VAULT_MIDDLE = (5.0, 45.0), (14.3, 34.5), 25.0
VAULT_LOW, VAULT_RADIUS, VAULT_PIECES = -25.22, 40.50, 24  # height of the arc's centre, its radius (L); brief
VAULT_WALL, VAULT_FOOT, VAULT_CROWN = 44.9, 10.0, 15.28  # L
RIM_DEEP, RIM_OUT = {1: 0.40, -1: 0.24}, 0.05  # M: on the arch over the hood, and on the inner one, in both photos that show it (h13.jpg, h16.jpg)
EAVE_DEEP, EAVE_RISE = 0.33, 0.05  # M; how far the underside of an eave rises to the wall (brief)
# Under the hood the vault's front draws back behind the door leaves: height of the arch's foot, then place and height of the wall behind (chosen).
ARCH_FOOT, ARCH_BACK, ARCH_BACK_TOP, INNER_ARCH_FOOT = 10.08, 33.95, 9.2, 8.4

# ---------------------------------------------------------------- small vaults (L)
SMALL_U, SMALL_WALLS, SMALL_FOOT = (15.5, 34.2), (15.55, 34.05), 9.83
SMALL_MIDDLE, SMALL_LOW, SMALL_RADIUS, SMALL_PIECES = 24.85, -6.94, 19.20, 16  # the last one brief
# Where the shapes between the large vaults end inside them: |v|, 2 cm apart, so that no two ends lie in one plane (chosen).
SMALL_END, MIDDLE_END, ANNEX_END = 14.33, 14.31, 14.35

# ---------------------------------------------------------------- middle roof and the strips to both fronts: |u| and height (L)
RIDGE, STRIP_FALL = 9.72, 0.076
MIDDLE_BEND, MIDDLE_SIDE, STRIP_BEND = (14.4, 8.55), (15.58, 8.60), 4.2
MIDDLE_FALL = (RIDGE - MIDDLE_BEND[1]) / MIDDLE_BEND[0]
STRIP_SIDE = (5.03, 10.012)  # the slants beside the strips end just inside the large vault
STRIP = ((0.0, RIDGE), (STRIP_BEND, RIDGE - STRIP_FALL * STRIP_BEND), STRIP_SIDE)  # its section
WEDGE_FROM, WEDGE_TOP, WEDGE_SIDE = 27.85, 10.42, 5.80  # brief; where the slope against dashes meets the vault beside the hood (chosen)

# ---------------------------------------------------------------- fronts: |u| and |v|
HOOD_V, HOOD_Z, HOOD_U, HOOD_END = (33.85, 35.55), (10.45, 9.90), 50.0, 33.85 + SUNK  # L
FRONT_V, FRONT_U = 35.43, 49.9  # the end walls and the middle wall (L)
OPENING_U = (5.1, 44.6)  # M
FASCIA_FOOT, WALL_FASCIA = 9.57, 0.22  # over the openings; depth of the band over the walls and along the sloped ends (M, all three ground photos)
SOFFIT_RISE = 0.1 / 1.07  # the underside rises by 0.1 m to the deepest leaf (brief)
LEAF_U = (44.60, 39.66, 34.72, 29.79, 24.85, 19.91, 14.97, 10.04, 5.10)  # M
LEAF_V = (35.12, 34.90, 34.69, 34.48, 34.48, 34.69, 34.90, 35.12)  # L
LEAF_FADE = (0.7, 0.9, 1.1, 1.3, 1.3, 1.1, 0.9, 0.7)  # how far down the shade under the hood reaches (brief; the four between chosen)
HEAD_TONE = 0.65  # brief
STEPS_SOUTH_EAST, STEPS_NORTH_WEST = 0.30, 0.55  # of the upright faces between two depths, lit as the front they stand in (brief)
SEAM_WIDE, SEAM_TONE = 0.10, 0.72  # as dark in all as the brief's 0.05 m at 0.45, which broke up from 1 km (app)
SMALL_DOOR = (42.4, 43.4, 2.65)  # u from and to, and head, in the north-west front (M on h16.jpg)
NOTCH = ((5.86, 33.85), (5.48, 34.47))  # where the hood's top ends just inside a large vault (from its arc)
LEAN_HIDES = 4.40  # below this height the lean-tos stand before the back walls of the ends (chosen, just under their eaves)
NOTCH_FOOT = 9.3  # behind its edge there the hood's body falls away inward, more steeply than anyone looks down (chosen)

# Louvres in the south-east arches: u and h of the dark outline (M). On h14.jpg it is a dark line round a pale field with a thin line across, not
# a dark field in a pale frame, and in the film of 2021 both read darker than their arch.
LOUVRES, LOUVRE_H = ((22.1, 28.2), (-26.7, -23.1)), (12.1, 13.1)
LOUVRE_LINE, LOUVRE_SIDE, LOUVRE_SLIT = 0.18, 0.10, (0.36, 0.06)  # its width above and below, at the sides; the thin line's height and width (M)
LOUVRE_TONE, SLIT_TONE = 0.68, 0.40  # of the field in the wall's paint and of the thin line (chosen from the film)
LAMPS_U, LAMP_Z, LAMP_V = [5.6 + 4.85 * k for k in range(9)], (9.56, 9.85), (35.53, 35.80)  # M; the back lies in the fascia (chosen)
# On h16.jpg the nearest heads are pale, 0.35 to 0.55 m wide and as high as the fascia. The lens is the lower front edge, cut so far in and up.
LAMP_WIDE, LENS, LAMP_FALL = 0.45, (0.12, 0.22), 0.04  # M; chosen; the top falls outward, turned away from the cab (chosen)
LAMP_GLOW = (0.29, 0.31, 0.35)  # cool, at 0.35 (brief)

# ---------------------------------------------------------------- annexes: |u|, v and height (L)
ANNEX_WALL, ANNEX_EDGE, ANNEX_DEEP = 49.9, 50.2, 0.27  # L, L, M
LEAN_IN, LOW_IN = VAULT_WALL - SUNK, SMALL_WALLS[1] - SUNK
FOLDS = ((0.0, 4.16), (2.2, 3.79), (6.3, 5.63), (9.6, 4.46), (ANNEX_END, 4.87))
YARD_U, YARD_V, YARD_NORTH = 40.9, 3.5, (14.7, 19.2)
END_WEDGE_FROM, END_WEDGE_RISE, END_WEDGE_U = 29.85, 0.20, (49.6, 49.9)  # brief; |u| where the steep small face stands (chosen)
FOOT_BAND, FOOT_TONE = 0.52, 0.80  # M; brief
SLIVER = 0.10  # how high a step between two roofs is at least to have a red edge (chosen)
RUNWAY_WINDOWS = [side * v for side in (-1, 1) for v in (5.4, 8.7, 26.4, 31.7)]  # M in the south half, S in the north one
CANOPY = ((24.9, 26.7), 2.75, 1.0, 0.10, 0.25)  # v, top at the wall, how far out, thick, and its fall outward (M on h16.jpg)

# ---------------------------------------------------------------- materials (brief): colour, roughness, reflection
PAINTS = {
    # The brief's white, #E4E5E3, stood 12 L* over the lightest wall of the map that faces the same way (app), against 8 allowed.
    "wall_white": ("#D8D9D7", 0.55, 1),
    "roof_white": ("#D9DAD8", 0.90, 1),
    # The brief's red, #AF5F64, measured C* 28.6 in the app, under its 30. At reflection 1 red faces seen edge-on came out paler than the wall.
    "trim_red": ("#B15A5C", 0.60, 0.3),
    "door_red": ("#B15A5C", 0.60, 0.3),
    "glass": ("#161C20", 0.15, 0.3),
    "dark_gap": ("#525558", 0.90, 0.3),  # twice the light of the brief's #3A3C3E, whose tones of 1.3 and 2.0 no file can hold
    "plant_grey": ("#B9BDBF", 0.65, 1),
    "lamp_lens": ("#D9DAD8", 0.40, 1),
}
GLASS_TINT = 1 / 0.3  # gives glass seen square on the reflection back that the 0.3 above takes from it (brief)
HOOD_TONE, UNDER_TONE = 0.62, 0.65  # brief
FOOT_STEP_TONE = 0.7  # of the darkest 0.15 m that ground_shade in common/mesh.py puts at the foot of a wall

# ---------------------------------------------------------------- images: pixels, metres (brief, "Images")
IMAGE, PICTURE, RIBS, RIB_SLOPE = 512, 4.88, 16, 0.18  # side; metres of wall to its width; ribs in it, and how steep their sides are
RIB_SHADE = 0.16  # how much darker the groove is than the crest, in the colour (brief)
SHEET_TONES = (1.0, 0.975, 0.99, 0.965, 0.985)  # one for each 0.98 m, at most 1.5 L* apart
PLAIN_SPOT = (1 / (4 * RIBS), 0.5)  # the crest of the first rib, where the relief is flat and the sheet has its full tone
# Windows, a quarter of the image each: width and height in metres, and the colour of the upper sash. On h16.jpg the upper sash is parted into
# small panes and paler than the lower one, and the large window has a blind there.
WINDOWS = {
    "plain": ((0, 0), (1.05, 1.25), "#2A3338"),
    "dim": ((1, 0), (1.05, 1.25), "#222A2F"),
    "large": ((0, 1), (1.35, 1.58), "#6B6862"),
    "tall": ((1, 1), (1.05, 1.70), "#2A3338"),
}
FRAME, PANE_FRAME, RAIL, BAR = "#8F9498", 0.08, 0.05, 0.03  # brief; brief; the rail between the sashes and the bars of the upper one (chosen)
SASH_PANES = (3, 2)  # small panes of the upper sash, across and up (h16.jpg)

LEVELS_LEFT = ()  # level faces hidden close behind an outer wall that stay: none


# Edges that gate 3 finds hidden at a small angle and that stay: ranges of |u|, |v| and height. Stills from the app show no mark at any of them:
# from the cab, 60 and 15 degrees wide, terrain flattening on and off, and from 300 m and 1 km.
DASHES_LEFT = (
    ((34.0, 50.3), (0.0, 33.0), (3.7, 5.0)),  # a slope of the folded roof behind the next one, and the lean-to behind its own wedge, white on white
    ((49.5, 50.0), (33.8, 33.9), (4.4, 5.4)),  # the outer end of a wedge behind the end wall
    ((4.9, 6.0), (33.8, 34.6), (9.9, 10.5)),  # the corners where a large vault and the hood run into each other
    ((44.0, 45.1), (33.8, 34.6), (9.9, 10.5)),
)
END_WEDGES = 3  # not at the north end of the runway side: the cab sees that lean-to whole, and a wedge there as a paler patch


# ================================================================ looks and heights
def on_wall(p, centre, axis):
    return p[axis] / PICTURE, p[2] / PICTURE


def on_roof(p, centre, axis):
    """For roofs that fall along u: their sheets run with the fall."""
    return p[1] / PICTURE, p[0] / PICTURE


def on_hood(p, centre, axis):
    return p[0] / PICTURE, p[1] / PICTURE


def on_spot(p, centre, axis):
    """For small faces and undersides, without ribs or sheets."""
    return PLAIN_SPOT


def paint(name, tone=1.0, uv=on_wall, cuts=()):
    """What a face looks like, as common/shell.py takes it."""
    return name, tone if callable(tone) else lambda p: tone, False, uv, cuts


WALL, ROOF, RED = paint("wall_white"), paint("roof_white", uv=on_roof), paint("trim_red")
HOOD, UNDER, UNDER_RED = paint("roof_white", HOOD_TONE, on_hood), paint("wall_white", UNDER_TONE, on_spot), paint("trim_red", UNDER_TONE)
UNSEEN = paint("wall_white", 0.94, on_spot)  # behind a lean-to: as light as ribbed wall is on average
# The red foot, as a cell: on the road side's northern lean-to, the end wall beside it and the north-west front's end walls. No other wall has one.
BAND = (-999, 999, -99, FOOT_BAND, paint("trim_red", FOOT_TONE))


def even_foot(tone):
    """A tone that leaves out the dark line along a wall's foot, but not the soft darkening above it."""
    return lambda p: (tone(p) if callable(tone) else tone) / (FOOT_STEP_TONE if p[2] < 0.2 else 1)


def arc(middle, low, radius, reach, pieces):
    """The points of a flat arc, |u| and height, from one foot to the other."""
    end = math.asin(reach / radius)
    return [(middle + radius * math.sin(t), low + radius * math.cos(t)) for t in np.linspace(-end, end, pieces + 1)]


def arch(depth, broken=()):
    """A large vault's section, or the line so far under it."""
    line = arc(VAULT_MIDDLE, VAULT_LOW, VAULT_RADIUS - depth, VAULT_U[1] - VAULT_MIDDLE, VAULT_PIECES)
    if "ellipse" not in broken:
        return line
    half = lambda a: math.sqrt(max(0.0, 1 - ((a - VAULT_MIDDLE) / 20) ** 2))
    return [(a, VAULT_FOOT + (VAULT_CROWN - VAULT_FOOT) * half(a) - 1.16 * depth) for a, _ in line]


def hood(b):
    """Height of the hood's top."""
    return float(np.interp(b, HOOD_V, HOOD_Z))


def soffit(b):
    """Height of the hood's underside over the doors."""
    return FASCIA_FOOT + SOFFIT_RISE * (HOOD_V[1] - b)


def lean(a):
    """Height of a lean-to's roof."""
    return 4.90 - 0.079 * (a - 45)


def low_roof(a):
    """Height of the low roof on the road side."""
    return 5.45 - 0.0755 * (a - 34.2)


# ================================================================ faces
class Part:
    """Adds faces to a shape in one quarter of the building: given by |u|, |v| and height, and mirrored into place."""

    def __init__(self, body, u=1, v=1):
        self.body, self.u, self.v = body, u, v

    def at(self, p):
        return self.u * p[0], self.v * p[1], p[2]

    def add(self, corners, look, out):
        self.body.add([self.at(p) for p in corners], look, self.at(out))

    def bent(self, corners, look, out):
        """A face of four corners that do not lie in one plane, parted from its first corner to its third."""
        a, b, c, d = corners
        self.add((a, b, c), look, out)
        self.add((a, c, d), look, out)

    def upright(self, ends, heights, out, look, cells=()):
        """A wall between two points seen from above. heights are its foot and its head, each one number or one at both ends."""
        low, high = ((h, h) if np.isscalar(h) else h for h in heights)
        axis = 0 if abs(ends[1][0] - ends[0][0]) > abs(ends[1][1] - ends[0][1]) else 1
        side = (self.u, self.v)[axis]
        placed = [(*sorted((side * a, side * b)), *rest) for a, b, *rest in cells]
        points = [self.at((*p, 0))[:2] for p in ends]
        shell.wall(self.body, points, (low, high), self.at((*out, 0)), (placed, look))


def new_shell(name):
    return shell.Shell(name, lambda u: 0.0)


def rounded(solid, middle, low):
    """Shades the roof of a vault as the arc it stands for."""
    turned = []
    for ids, material, uvs, normals, shades in solid.triangles:
        if material == "roof_white":
            points = [solid.points[i] for i in ids]
            normals = [normalised([p[0] - middle, 0, p[2] - low]) for p in points]
        turned.append((ids, material, uvs, normals, shades))
    solid.triangles = turned
    return solid


def rectangle(u, v, z):
    return [(*p, z) for p in shell.rectangle(u, v)]


# ================================================================ large vaults
class Vault:
    """One large vault: roof, both arches with their rims, the long walls, and the eave on its outer side."""

    def __init__(self, sides, foot, broken):
        self.body, self.foot, self.south_east = new_shell("large vault"), foot, sides[1] < 0
        self.part, self.side = Part(self.body, *sides), sides[0]
        self.outer = arch(0, broken)
        self.top = self.outer[0][1]  # the arc's own height at its feet
        self.inner = {way: arch(deep, broken) for way, deep in RIM_DEEP.items()}
        self.roof()
        for b, way in ((VAULT_V[0], -1), (VAULT_V[1], 1)):
            self.rim(b, way)
        self.eave()
        self.inner_arch()
        self.front_arch()
        self.long_walls()

    def roof(self):
        b0, b1 = VAULT_V[0] - RIM_OUT, VAULT_V[1] + RIM_OUT
        for (a0, z0), (a1, z1) in pairwise(self.outer):
            self.part.add([(a0, b0, z0), (a1, b0, z1), (a1, b1, z1), (a0, b1, z0)], ROOF, (0, 0, 1))

    def line(self, way):
        """The head of an arch's wall, under its rim: from the inner side to the long wall, which stands in from the eave."""
        (a0, z0), (a1, z1) = self.inner[way][-2:]
        return [*self.inner[way][:-1], (VAULT_WALL, z0 + (z1 - z0) * (VAULT_WALL - a0) / (a1 - a0))]

    def rim(self, b, way):
        """The red band round an arch, which stands proud of its wall."""
        face, add, inner = b + way * RIM_OUT, self.part.add, self.inner[way]
        for (p, q), (r, s) in zip(pairwise(self.outer), pairwise(inner)):
            add([(p[0], face, p[1]), (q[0], face, q[1]), (s[0], face, s[1]), (r[0], face, r[1])], RED, (0, way, 0))
            add([(r[0], b, r[1]), (s[0], b, s[1]), (s[0], face, s[1]), (r[0], face, r[1])], UNDER_RED, (0, 0, -1))
        for k, out in ((0, -1), (-1, 1)):
            (a, high), (_, low) = self.outer[k], inner[k]
            add([(a, b, low), (a, face, low), (a, face, high), (a, b, high)], RED, (out, 0, 0))
        under, edge = self.top - EAVE_DEEP, VAULT_U[1]
        # Beside the long wall a deep rim hangs lower than the eave and shows its back there; past a shallow one the eave shows its end.
        corner = [(VAULT_WALL, b, self.line(way)[-1][1]), (edge, b, inner[-1][1]), (edge, b, under), (VAULT_WALL, b, under + EAVE_RISE)]
        add(corner, RED, (0, -way if inner[-1][1] < under else way, 0))

    def eave(self):
        under, edge, (b0, b1) = self.top - EAVE_DEEP, VAULT_U[1], VAULT_V
        self.part.add([(edge, b0, under), (edge, b1, under), (edge, b1, self.top), (edge, b0, self.top)], RED, (1, 0, 0))
        wall = [(VAULT_WALL, b, under + EAVE_RISE) for b in (b1, b0)]
        self.part.add([(edge, b0, under), (edge, b1, under), *wall], UNDER, (0, 0, -1))

    def inner_arch(self):
        b, ends = VAULT_V[0], (VAULT_U[0], VAULT_WALL)
        for (a0, z0), (a1, z1) in pairwise(self.line(-1)):
            self.part.upright(((a0, b), (a1, b)), (INNER_ARCH_FOOT, (z0, z1)), (0, -1), WALL)
        self.part.upright([(a, b) for a in ends], (self.foot, INNER_ARCH_FOOT), (0, -1), WALL)

    def front_arch(self):
        """The arch over the hood. Its foot lies in the hood; there the front draws back, clear of the door leaves."""
        b, line, cells = VAULT_V[1], self.line(1), list(louvre_cells(self.side)) if self.south_east else []
        feet = [min(ARCH_FOOT, z - SUNK) for _, z in line]
        for (one, two), low in zip(pairwise(line), pairwise(feet)):
            self.part.upright(((one[0], b), (two[0], b)), (low, (one[1], two[1])), (0, 1), WALL, cells)
        a = [p[0] for p in line]
        for i, j in ((0, 1), (1, -2), (-2, -1)):
            back = [(a[k], ARCH_BACK, ARCH_BACK_TOP) for k in (j, i)]
            self.part.bent([(a[i], b, feet[i]), (a[j], b, feet[j]), *back], WALL, (0, 1, -1))
        self.part.upright(((a[0], ARCH_BACK), (a[-1], ARCH_BACK)), (self.foot, ARCH_BACK_TOP), (0, 1), WALL)
        self.feet = feet

    def long_walls(self):
        heads = {VAULT_U[0]: self.top, VAULT_WALL: self.top - EAVE_DEEP + EAVE_RISE}
        for (a, head), way, low in zip(heads.items(), (-1, 1), (self.feet[0], self.feet[-1])):
            self.part.upright(((a, VAULT_V[0]), (a, ARCH_BACK)), (self.foot, head), (way, 0), WALL)
            self.part.upright(((a, ARCH_BACK), (a, VAULT_V[1])), ((ARCH_BACK_TOP, low), head), (way, 0), WALL)
        self.part.add(rectangle(tuple(heads), (VAULT_V[0], ARCH_BACK), self.foot), WALL, (0, 0, -1))

    def solid(self):
        return rounded(self.body.solid(), self.side * VAULT_MIDDLE, VAULT_LOW)


def louvre_cells(side):
    """The louvres of the south-east arches, as cells along |u|: dark lines round a pale field with one thin line across it."""
    dark, field, slit = paint("dark_gap", 0.5), paint("wall_white", LOUVRE_TONE, on_spot), paint("wall_white", SLIT_TONE, on_spot)
    (low, high), (at, thick) = LOUVRE_H, LOUVRE_SLIT
    for ends in LOUVRES:
        if ends[0] * side > 0:
            a0, a1 = sorted(map(abs, ends))
            yield a0, a1, low, high, dark
            yield a0 + LOUVRE_SIDE, a1 - LOUVRE_SIDE, low + LOUVRE_LINE, high - LOUVRE_LINE, field
            yield a0 + 2 * LOUVRE_SIDE, a1 - 2 * LOUVRE_SIDE, low + at, low + at + thick, slit


# ================================================================ small vaults, middle roof
def build_small_vault(side, foot):
    body = new_shell("small vault")
    part, under = Part(body, side), SMALL_FOOT - EAVE_DEEP
    curve = arc(SMALL_MIDDLE, SMALL_LOW, SMALL_RADIUS, SMALL_U[1] - SMALL_MIDDLE, SMALL_PIECES)[::-1]
    (e0, e1), (w0, w1) = SMALL_U, SMALL_WALLS
    section = [(w0, foot), (w1, foot), (w1, under + EAVE_RISE), (e1, under), *curve, (e0, under), (w0, under + EAVE_RISE)]
    looks = [WALL, WALL, UNDER, RED, *[ROOF] * SMALL_PIECES, RED, UNDER, WALL]
    for (s, t), look in zip(pairwise([*section, section[0]]), looks, strict=True):
        ring = [(*(p[0], b), p[1]) for p, b in ((s, -SMALL_END), (t, -SMALL_END), (t, SMALL_END), (s, SMALL_END))]
        part.add(ring, look, normalised([t[1] - s[1], 0, s[0] - t[0]]))
    for way in (-1, 1):
        part.add([(a, way * SMALL_END, z) for a, z in section], WALL, (0, way, 0))
    return rounded(body.solid(), side * SMALL_MIDDLE, SMALL_LOW)


def build_middle(foot, broken):
    """The low roof between the vaults with its strips to both fronts, as one shape."""
    body = new_shell("middle roof")
    for u in (-1, 1):
        for v in (-1, 1):
            quarter = Part(body, u, v)
            middle_quarter(quarter, foot)
            (strip_end if "wedges" in broken else strip_wedge)(quarter, foot)
    return body.solid()


def middle_quarter(part, foot):
    bend, side, (edge, edge_z) = MIDDLE_BEND, MIDDLE_SIDE, STRIP_SIDE
    at = lambda a: RIDGE - MIDDLE_FALL * a
    for (a0, z0), (a1, z1) in pairwise(((0.0, RIDGE), bend, side)):
        part.add([(a0, 0, z0), (a1, 0, z1), (a1, MIDDLE_END, z1), (a0, MIDDLE_END, z0)], ROOF, (0, 0, 1))
        low = max(a0, edge)
        part.upright(((low, MIDDLE_END), (a1, MIDDLE_END)), (foot, (z0 if low == a0 else at(low), z1)), (0, 1), WALL)
    part.upright(((side[0], 0), (side[0], MIDDLE_END)), (foot, side[1]), (1, 0), WALL)
    part.add(rectangle((0, side[0]), (0, MIDDLE_END), foot), WALL, (0, 0, -1))
    part.upright(((STRIP_BEND, MIDDLE_END), (edge, MIDDLE_END)), ((at(STRIP_BEND), at(edge)), (at(STRIP_BEND), edge_z)), (0, -1), WALL)
    # The strip falls a little less steeply than the middle roof, and turns from the one slope to the other on the way.
    starts = ((0, RIDGE), (STRIP_BEND, at(STRIP_BEND)), STRIP_SIDE)
    for ((a0, s0), (a1, s1)), ((_, z0), (_, z1)) in zip(pairwise(starts), pairwise(STRIP)):
        part.bent([(a0, MIDDLE_END, s0), (a1, MIDDLE_END, s1), (a1, WEDGE_FROM, z1), (a0, WEDGE_FROM, z0)], ROOF, (0, 0, 1))
    part.upright(((edge, MIDDLE_END), (edge, WEDGE_FROM)), (foot, edge_z), (1, 0), WALL)
    part.add(rectangle((0, edge), (MIDDLE_END, WEDGE_FROM), foot), WALL, (0, 0, -1))


def strip_wedge(part, foot):
    """The last metres to the hood rise to a level line at its inner edge, so that no edge of the roof shows through the hood as dashes."""
    (a0, z0), (a1, z1), (a2, z2) = STRIP
    top = [(a, HOOD_END, WEDGE_TOP) for a in (a0, a1, WEDGE_SIDE)]
    part.bent([(a0, WEDGE_FROM, z0), (a1, WEDGE_FROM, z1), top[1], top[0]], ROOF, (0, 0, 1))
    # Parted the other way, or the slant would dip under the vault's edge and show 8 cm of its wall.
    part.bent([(a2, WEDGE_FROM, z2), top[2], top[1], (a1, WEDGE_FROM, z1)], ROOF, (0, 0, 1))
    part.upright(((0, HOOD_END), (WEDGE_SIDE, HOOD_END)), (foot, WEDGE_TOP), (0, 1), WALL)
    edge = STRIP_SIDE
    part.upright(((edge[0], WEDGE_FROM), (WEDGE_SIDE, HOOD_END)), (foot, (edge[1], WEDGE_TOP)), (1, 0), WALL)
    part.add([(0, WEDGE_FROM, foot), (edge[0], WEDGE_FROM, foot), (WEDGE_SIDE, HOOD_END, foot), (0, HOOD_END, foot)], WALL, (0, 0, -1))


def strip_end(part, foot):
    """The strip run on level to the hood, for the proof that the gate against dashes finds it."""
    for (a0, z0), (a1, z1) in pairwise(STRIP):
        part.add([(a0, WEDGE_FROM, z0), (a1, WEDGE_FROM, z1), (a1, HOOD_END, z1), (a0, HOOD_END, z0)], ROOF, (0, 0, 1))
        part.upright(((a0, HOOD_END), (a1, HOOD_END)), (foot, (z0, z1)), (0, 1), WALL)
    edge = STRIP_SIDE[0]
    part.upright(((edge, WEDGE_FROM), (edge, HOOD_END)), (foot, STRIP_SIDE[1]), (1, 0), WALL)
    part.add(rectangle((0, edge), (WEDGE_FROM, HOOD_END), foot), WALL, (0, 0, -1))


# ================================================================ fronts: hood, doors, end walls and middle wall
class Front:
    """One long front from the hood's top down into the ground. v is 1 for the north-west and -1 for the south-east."""

    def __init__(self, v, foot, broken):
        self.body, self.v, self.foot = new_shell("front"), v, foot
        self.leaves, self.steps_lit = (34.69,) * 8 if "leaves" in broken else LEAF_V, "steps" not in broken
        for u in (-1, 1):
            self.u, self.part = u, Part(self.body, u, v)
            self.top()
            self.back()
            self.fascia()
            self.walls()
            self.doors()

    def top(self):
        """The hood's top, which ends just inside the large vault, and the slope behind that edge."""
        ((p, b0), (q, b1)), edge = NOTCH, HOOD_V[1]
        add, far = self.part.add, lambda a: 2 * VAULT_MIDDLE - a
        for plan in (
            ((0, b0), (p, b0), (q, b1), (0, b1)),
            ((far(p), b0), (HOOD_U, b0), (HOOD_U, b1), (far(q), b1)),
            ((0, b1), (HOOD_U, b1), (HOOD_U, edge), (0, edge)),
        ):
            add([(a, b, hood(b)) for a, b in plan], HOOD, (0, 0, 1))
        add([(q, b1, hood(b1)), (far(q), b1, hood(b1)), (far(p), b0, NOTCH_FOOT), (p, b0, NOTCH_FOOT)], WALL, (0, -1, 0.5))
        for end, out in ((lambda a: a, 1), (far, -1)):
            add([(end(p), b0, hood(b0)), (end(q), b1, hood(b1)), (end(p), b0, NOTCH_FOOT)], WALL, (out, 0, 0))

    def back(self):
        b, near = HOOD_V[0], NOTCH[0][0]
        far = 2 * VAULT_MIDDLE - near
        for a0, a1, low, high in ((0, near, self.foot, HOOD_Z[0]), (near, far, self.foot, NOTCH_FOOT), (far, FRONT_U, LEAN_HIDES, HOOD_Z[0])):
            self.part.upright(((a0, b), (a1, b)), (low, high), (0, -1), WALL)
        self.part.upright(((far, b), (FRONT_U, b)), (self.foot, LEAN_HIDES), (0, -1), UNSEEN, self.side_band())
        self.part.upright(((FRONT_U, b), (HOOD_U, b)), (HOOD_Z[0] - WALL_FASCIA, HOOD_Z[0]), (0, -1), RED)

    def side_band(self):
        """The red foot of the walls beside the road side's northern lean-to, or none at the other three ends."""
        return (BAND,) if self.u > 0 and self.v > 0 else ()

    def fascia(self):
        """The red edge of the hood: deeper over the doors, and along its sloped end."""
        (back, edge), (low, high), add = HOOD_V, OPENING_U, self.part.add
        under = lambda a, b: (a, b, hood(b) - WALL_FASCIA)
        for a0, a1, foot in ((0, low, HOOD_Z[1] - WALL_FASCIA), (low, high, FASCIA_FOOT), (high, HOOD_U, HOOD_Z[1] - WALL_FASCIA)):
            self.part.upright(((a0, edge), (a1, edge)), (foot, HOOD_Z[1]), (0, 1), RED)
        add([under(HOOD_U, back), under(HOOD_U, edge), (HOOD_U, edge, HOOD_Z[1]), (HOOD_U, back, HOOD_Z[0])], RED, (1, 0, 0))
        for (a0, a1), (b0, b1) in (((0, low), (FRONT_V, edge)), ((high, HOOD_U), (FRONT_V, edge)), ((FRONT_U, HOOD_U), (back, FRONT_V))):
            add([under(a0, b0), under(a1, b0), under(a1, b1), under(a0, b1)], UNDER_RED, (0, 0, -1))
        for a, out in ((low, -1), (high, 1)):
            add([(a, FRONT_V, soffit(FRONT_V)), (a, edge, FASCIA_FOOT), under(a, edge), under(a, FRONT_V)], RED, (out, 0, 0))

    def walls(self):
        (low, high), back, head = OPENING_U, HOOD_V[0], hood(FRONT_V) - WALL_FASCIA
        upright, plain = self.part.upright, paint("wall_white", even_foot(1.0))
        upright(((0, FRONT_V), (low, FRONT_V)), (self.foot, head), (0, 1), plain)
        upright(((high, FRONT_V), (FRONT_U, FRONT_V)), (self.foot, head), (0, 1), *((WALL, (BAND,)) if self.v > 0 else (plain, ())))
        upright(((FRONT_U, back), (FRONT_U, FRONT_V)), (self.foot, (hood(back) - WALL_FASCIA, head)), (1, 0), WALL, self.side_band())
        for a, leaf, out in ((low, self.leaves[-1], 1), (high, self.leaves[0], -1)):
            upright(((a, leaf), (a, FRONT_V)), (self.foot, (soffit(leaf), soffit(FRONT_V))), (out, 0), self.step("wall_white"))
        for span in ((0, low), (high, FRONT_U)):
            self.part.add(rectangle(span, (back, FRONT_V), self.foot), WALL, (0, 0, -1))

    def step(self, name):
        """The look of an upright face between two depths. solid() lights it as the front it stands in."""
        return paint(name, even_foot(STEPS_SOUTH_EAST if self.v < 0 else STEPS_NORTH_WEST), on_spot)

    def doors(self):
        name = "door_red" if self.u < 0 and self.v < 0 else "wall_white"
        seam, edge = paint(name, even_foot(SEAM_TONE), on_spot), HOOD_V[1]
        over = paint(name, uv=on_spot)  # as light as wall and leaves: darker, or white over red leaves, it drew a line along their heads
        for k, ((a1, a0), b) in enumerate(zip(pairwise(LEAF_U), self.leaves)):
            head = soffit(b)
            shade = lambda p, head=head, reach=LEAF_FADE[k]: HEAD_TONE + (1 - HEAD_TONE) * min(max((head - p[2]) / reach, 0), 1)
            cells = [(LEAF_U[4] - SEAM_WIDE / 2, LEAF_U[4] + SEAM_WIDE / 2, -99, 99, seam)]
            if self.u > 0 and self.v > 0:
                cells.append((*SMALL_DOOR[:2], -99, SMALL_DOOR[2], paint("dark_gap", 0.65)))
            look = paint(name, even_foot(shade), cuts=((2, head - LEAF_FADE[k]),))
            self.part.upright(((a0, b), (a1, b)), (self.foot, head), (0, 1), look, cells)
            self.part.add([(a0, b, head), (a1, b, head), (a1, edge, FASCIA_FOOT), (a0, edge, FASCIA_FOOT)], over, (0, 0, -1))
            self.part.add(rectangle((a0, a1), (HOOD_V[0], b), self.foot), WALL, (0, 0, -1))
        for a, one, two in zip(LEAF_U[1:-1], self.leaves, self.leaves[1:]):
            if one != two:  # the step shows on the side of the leaf that stands farther out
                out = 1 if two > one else -1
                self.part.upright(((a, one), (a, two)), (self.foot, (soffit(one), soffit(two))), (out, 0), self.step(name))

    def solid(self):
        """The shape, with some of its faces lit as the wall beside them. A twentieth of a face's own direction stays in, so that it faces outward."""
        made = self.body.solid()
        for k, (ids, material, uvs, normals, shades) in enumerate(made.triangles):
            p = np.array([made.points[i] for i in ids])
            if self.is_hidden_foot(p):
                normals = [normalised([np.sign(p[0, 0]), -0.05 * self.v, 0])] * 3
            elif self.steps_lit and is_door_step(p, material):
                normals = [normalised([0.05 * np.sign(normals[0][0]), self.v, 0])] * 3
            made.triangles[k] = (ids, material, uvs, normals, shades)
        return made

    @staticmethod
    def is_hidden_foot(p):
        """Whether a triangle is of the back walls' foot behind a lean-to: the app's anti-aliasing draws its edge at the end wall as a line."""
        far = 2 * VAULT_MIDDLE - NOTCH[0][0]
        back = np.ptp(p[:, 1]) < 1e-4 and abs(abs(p[0, 1]) - HOOD_V[0]) < 1e-4
        return back and p[:, 2].max() <= LEAN_HIDES and np.abs(p[:, 0]).min() > far - 1e-3


def is_door_step(p, material):
    """Whether a triangle is of a leaf's step or a jamb. Lit from its own side it is pale where the front is dark, and black at night (app)."""
    if material not in ("wall_white", "door_red") or np.ptp(p[:, 0]) >= 1e-4 or abs(p[0, 0]) > 44.7:
        return False
    deep = np.abs(p[:, 1])
    return deep.min() >= 34.4 and deep.max() <= 35.5


# ================================================================ annexes
class Strip(NamedTuple):
    """A stretch of an annex along v: from and to, and its roof's section at both ends, |u| and height from the inside out."""

    v: tuple
    lines: tuple


def span(line, column, foot):
    """What a section holds between two |u|: its lower and upper heights at both, or None where it has nothing."""
    if column[0] < line[0][0] - 1e-6 or column[1] > line[-1][0] + 1e-6:
        return None
    highs = tuple(np.interp(column, *zip(*line)))
    if sum(column) / 2 < ANNEX_WALL:
        return (foot, foot), highs
    return tuple(line[-1][1] - ANNEX_DEEP + EAVE_RISE * (ANNEX_EDGE - a) / (ANNEX_EDGE - ANNEX_WALL) for a in column), highs


def beyond(mine, other):
    """The parts of one span that another does not cover."""
    if mine is None:
        return []
    if other is None or sum(other[1]) <= sum(mine[0]) or sum(other[0]) >= sum(mine[1]):
        return [mine]
    found = []
    if sum(mine[1]) > sum(other[1]) + 1e-6:
        found.append((other[1], mine[1]))
    if sum(mine[0]) < sum(other[0]) - 1e-6:
        found.append((mine[0], other[0]))
    return found


def columns(lines, foot):
    """The |u| between which two sections, or one, run straight and do not cross."""
    marks = {a for line in lines for a, _ in line} | {ANNEX_WALL for line in lines if line[-1][0] > ANNEX_WALL}
    crossings = set()
    for a, b in pairwise(sorted(marks)):
        spans = [span(line, (a, b), foot) for line in lines]
        for one, two in product(*spans) if len(spans) == 2 and None not in spans else ():
            d0, d1 = one[0] - two[0], one[1] - two[1]
            if d0 * d1 < -1e-9:
                crossings.add(a + (b - a) * d0 / (d0 - d1))
    return pairwise(sorted(marks | crossings))


class Annex:
    """A low building along one side: strips with roofs of their own, one wall and one red eave, as one closed shape. band is the cell of
    the red foot, or empty."""

    def __init__(self, side, strips, cells, band, foot):
        self.body, self.foot, self.cells, self.band = new_shell("annex"), foot, cells, band
        self.part = Part(self.body, side)
        for strip in strips:
            self.roof(strip)
            self.walls(strip)
        for one, two in zip([None, *strips], [*strips, None]):
            self.step(one, two)

    def roof(self, strip):
        (one, two), (v0, v1) = strip.lines, strip.v
        if abs(v0) > abs(v1):  # a wedge is parted from its foot, which is the end nearer to the middle
            one, two, v0, v1 = two, one, v1, v0
        for (p, q), (r, s) in zip(pairwise(one), pairwise(two)):
            corners = [(p[0], v0, p[1]), (q[0], v0, q[1]), (s[0], v1, s[1]), (r[0], v1, r[1])]
            flat = abs((p[1] - q[1]) - (r[1] - s[1])) < 1e-6
            (self.part.add if flat else self.part.bent)(corners, ROOF, (0, 0, 1))

    def walls(self, strip):
        (v0, v1), (one, two) = strip.v, strip.lines
        edge, inner, ends = one[-1][0], one[0][0], (one[-1][1], two[-1][1])
        wall, lower = min(edge, ANNEX_WALL), tuple(z - ANNEX_DEEP for z in ends)
        self.part.upright(((edge, v0), (edge, v1)), (lower, ends), (1, 0), RED)
        heads = lower
        if edge > wall:
            heads = tuple(z + EAVE_RISE for z in lower)
            self.part.add([(edge, v0, lower[0]), (edge, v1, lower[1]), (wall, v1, heads[1]), (wall, v0, heads[0])], UNDER_RED, (0, 0, -1))
        self.part.upright(((wall, v0), (wall, v1)), (self.foot, heads), (1, 0), WALL, (*self.band, *self.cells))
        self.part.upright(((inner, v0), (inner, v1)), (self.foot, (one[0][1], two[0][1])), (-1, 0), WALL)
        self.part.add(rectangle((inner, wall), (v0, v1), self.foot), WALL, (0, 0, -1))

    def step(self, one, two):
        """The upright faces where two neighbours differ, or where the last one ends."""
        lines = (one and one.lines[1], two and two.lines[0])
        v = one.v[1] if one else two.v[0]
        for column in columns([line for line in lines if line], self.foot):
            spans = [line and span(line, column, self.foot) for line in lines]
            for mine, other, way in ((*spans, 1), (*spans[::-1], -1)):
                for lows, highs in beyond(mine, other):
                    self.closing((column, v, way), lows, highs)

    def closing(self, place, lows, highs):
        """One upright face across the annex, with the red edge along its head and what the annex has at its foot."""
        column, v, way = place
        ends, under = [(a, v) for a in column], tuple(z - ANNEX_DEEP for z in highs)
        if min(h - low for h, low in zip(under, lows)) < 0.02:
            thick = max(h - low for h, low in zip(highs, lows))  # a sliver of a few centimetres in red showed as a dark dash (app)
            self.part.upright(ends, (lows, highs), (0, way), RED if thick > SLIVER else ROOF)
            return
        self.part.upright(ends, (under, highs), (0, way), RED)
        self.part.upright(ends, (lows, under), (0, way), WALL, self.band if lows[0] == self.foot else ())

    def solid(self):
        return self.body.solid()


def end_wedge(way, rises):
    """The last metres of a lean-to, which rise toward the front's back wall but for a strip along the eave."""
    foot = [(a, lean(a)) for a in (LEAN_IN, *END_WEDGE_U, ANNEX_EDGE)]
    rise = END_WEDGE_RISE * (HOOD_END - END_WEDGE_FROM) if rises else 0
    high = [(a, z + rise * (k < 2)) for k, (a, z) in enumerate(foot)]
    if way > 0:
        return Strip((END_WEDGE_FROM, HOOD_END), (foot, high))
    return Strip((-HOOD_END, -END_WEDGE_FROM), (high, foot))


def level_along(v, height, a0, a1):
    """A strip whose roof has the same section at both ends."""
    line = [(a, height(a)) for a in (a0, a1)]
    return Strip(v, (line, line))


def runway_strips(broken):
    table = [(-v, h) for v, h in FOLDS[:0:-1]] + list(FOLDS)
    folds = [Strip((v0, v1), tuple([(LOW_IN, h), (ANNEX_EDGE, h)] for h in (h0, h1))) for (v0, h0), (v1, h1) in pairwise(table)]
    south, north = (level_along(v, lean, LEAN_IN, ANNEX_EDGE) for v in ((-END_WEDGE_FROM, -ANNEX_END), (ANNEX_END, END_WEDGE_FROM)))
    return [end_wedge(-1, "wedges" not in broken), south, *folds, north, end_wedge(1, False)]


def road_strips(broken):
    """The two annexes on the road side, parted by an open yard; a second yard is cut into the southern one."""
    yard = ANNEX_EDGE if "yards" in broken else YARD_U
    gap = YARD_NORTH[0] + SUNK if "yards" in broken else YARD_NORTH[1]
    wedges = "wedges" not in broken
    south = [
        end_wedge(-1, wedges),
        level_along((-END_WEDGE_FROM, -ANNEX_END), lean, LEAN_IN, ANNEX_EDGE),
        level_along((-ANNEX_END, -YARD_V), low_roof, LOW_IN, ANNEX_EDGE),
        level_along((-YARD_V, YARD_V), low_roof, LOW_IN, yard),
        level_along((YARD_V, ANNEX_END), low_roof, LOW_IN, ANNEX_EDGE),
        level_along((ANNEX_END, YARD_NORTH[0]), low_roof, LEAN_IN, ANNEX_EDGE),
    ]
    return south, [level_along((gap, END_WEDGE_FROM), lean, LEAN_IN, ANNEX_EDGE), end_wedge(1, wedges)]


def window(middle, kind, low=1.35):
    """A flush window. Its frame and bars are in its picture: cells of a few centimetres would crawl in a view from afar."""
    (column, row), (wide, tall), _ = WINDOWS[kind]
    v0 = middle - wide / 2
    place = lambda p, centre, axis: ((column + (p[axis] - v0) / wide) / 2, (row + (p[2] - low) / tall) / 2)
    return v0, v0 + wide, low, low + tall, paint("glass", uv=place)


def road_cells():
    """Windows and doors of the road side (M)."""
    windows = [window(23.1, "plain"), window(27.7, "dim"), window(31.8, "large", 1.02), window(-27.4, "dim"), window(-25.2, "plain")]
    windows += [window(v, "tall", 0.95) for v in (5.8, 8.25, 10.4, 12.55)]
    door, over = paint("wall_white", 0.85, on_spot), paint("wall_white", 0.75)
    return [*windows, (25.5, 26.5, -99, 2.1, door), (25.2, 26.4, 2.85, 4.0, over), (-23.6, -20.6, -99, 2.75, RED)]


def build_canopy():
    v, top, wide, thick, fall = CANOPY
    inner, outer = ANNEX_WALL - SUNK, ANNEX_WALL + wide
    section = [(inner, top - thick), (outer, top - fall - thick), (outer, top - fall), (inner, top)]
    plain = paint("wall_white", uv=on_spot)
    looks = [UNDER, plain, plain, plain, plain]
    return shell.profile("canopy", 1, v, section, looks, ground=lambda u: 0.0)


def build_lamps():
    """Eighteen small floodlights on the north-west hood: boxes whose lower front edge is the lens."""
    grey, lens, (low, high), (back, front) = paint("plant_grey"), paint("lamp_lens"), LAMP_Z, LAMP_V
    section = [(back, low), (front - LENS[0], low), (front, low + LENS[1]), (front, high - LAMP_FALL), (back, high)]
    looks = [grey, lens, grey, grey, grey, grey]
    places = [side * u for side in (-1, 1) for u in LAMPS_U]
    reach = lambda u: (u - LAMP_WIDE / 2, u + LAMP_WIDE / 2)
    return [shell.profile("lamp", 0, reach(u), section, looks, ground=lambda u: 0.0) for u in places]


# ================================================================ images and materials
def draw_ribs():
    """Sheets of slightly different tone, the same with upright ribs in them, and the ribs as relief.

    Sixteen ribs, each begun at mid-height, average to flat when shrunk. Relief alone vanishes in the
    shade, so the groove is darker in the colour too.
    """
    across = (np.arange(IMAGE) + 0.5) / IMAGE
    tone = np.array(SHEET_TONES)[(across * len(SHEET_TONES)).astype(int)]
    wave = np.sin(2 * math.pi * RIBS * across)
    height = RIB_SLOPE * PICTURE / RIBS / (2 * math.pi) * wave
    ribbed = tone * (1 - RIB_SHADE * ((1 - wave) / 2) ** 2)
    sheets, walls = (textures.to_srgb(np.tile(drawn[None, :, None], (IMAGE, 1, 3))) for drawn in (tone, ribbed))
    return sheets, walls, textures.normal_map(np.tile(height, (IMAGE, 1)), PICTURE, PICTURE)


def covered(places, middle, wide, pixel):
    """How much of each pixel a bar covers, 0 to 1. All in metres."""
    return np.clip((wide / 2 - np.abs(places - middle)) / pixel + 0.5, 0, 1)


def draw_window(size, upper):
    """One window with two sashes: the lower one a single dark pane, the upper one parted into small panes."""
    pixels, (wide, tall), (across, up) = IMAGE // 2, size, SASH_PANES
    x, z = ((np.arange(pixels) + 0.5) * side / pixels for side in size)
    middle, top = tall / 2, tall - PANE_FRAME
    glass = np.where((z > middle)[:, None, None], textures.rgb(upper), textures.rgb(PAINTS["glass"][0])) * np.ones((1, pixels, 1))
    bars_u = [covered(x, PANE_FRAME + (wide - 2 * PANE_FRAME) * k / across, BAR, wide / pixels) for k in range(1, across)]
    bars_z = [covered(z, middle + (top - middle) * k / up, BAR, tall / pixels) for k in range(1, up)]
    small = np.maximum(np.max(bars_u, axis=0)[None, :], np.max(bars_z, axis=0)[:, None]) * (z > middle)[:, None]
    sides = np.max([covered(x, at, 2 * PANE_FRAME, wide / pixels) for at in (0, wide)], axis=0)
    ends = np.max([covered(z, at, 2 * PANE_FRAME, tall / pixels) for at in (0, tall)] + [covered(z, middle, RAIL, tall / pixels)], axis=0)
    return textures.blend(glass, textures.rgb(FRAME), np.maximum(small, np.maximum(sides[None, :], ends[:, None])))


def draw_windows():
    """All kinds of window, a quarter of the image each. They meet in their frames, so that a shrunk image mixes frame with frame."""
    drawn, half = np.empty((IMAGE, IMAGE, 3)), IMAGE // 2
    for (column, row), size, upper in WINDOWS.values():
        drawn[row * half : (row + 1) * half, column * half : (column + 1) * half] = draw_window(size, upper)
    return drawn


def make_materials(broken):
    sheets, walls, relief = draw_ribs()
    sheet = textures.image("sheet_tones", sheets)
    ribs = sheet if "ribs" in broken else textures.image("wall_ribs", walls)
    more = {
        "wall_white": {"base": ribs, "normal": textures.image("rib_relief", relief, data=True)},
        "roof_white": {"base": sheet},
        "glass": {"colour": "#FFFFFF", "base": textures.image("windows", draw_windows()), "tint": (GLASS_TINT,) * 3},
        "lamp_lens": {"glow": LAMP_GLOW},
    }
    if "glow" in broken:
        more["glass"]["glow"] = LAMP_GLOW
    looks = {name: {"colour": colour, "roughness": rough, "reflection": shine} for name, (colour, rough, shine) in PAINTS.items()}
    return {name: textures.material(name, **(look | more.get(name, {}))) for name, look in looks.items()}


# ================================================================ putting it together


def shapes(broken):
    feet = (SKIRT + FOOT_STEP * k for k in count())
    windows = [window(v, kind) for v, kind in zip(RUNWAY_WINDOWS, ("plain", "dim") * 4)]
    yield Annex(-1, runway_strips(broken), windows, (BAND,) if "band" in broken else (), next(feet)).solid()
    for strips, band in zip(road_strips(broken), ((), (BAND,))):
        yield Annex(1, strips, road_cells(), band, next(feet)).solid()
    for v in (-1, 1):
        yield Front(v, next(feet), broken).solid()
    for sides in ((-1, -1), (-1, 1), (1, -1), (1, 1)):
        yield Vault(sides, next(feet), broken).solid()
    for side in (-1, 1):
        yield build_small_vault(side, next(feet))
    yield build_middle(next(feet), broken)
    yield build_canopy()
    yield from build_lamps()


def build(broken):
    solids, made = list(shapes(broken)), {}
    for solid in solids:
        made[solid.name] = made.get(solid.name, 0) + len(solid.triangles)
    print("PARTS, triangles", made)
    return to_object("koak north field hangar", solids, make_materials(broken))


# ================================================================ measures: the brief's gates, on the file read back from disk
CAB = {  # the controller's eye in the frame of each hangar, terrain flattening on and off (brief)
    "A": ((-1350.0, -1220.3, 70.28), (-1350.0, -1220.3, 72.70)),
    "B": ((-1350.1, -1057.9, 70.24), (-1350.1, -1057.9, 72.56)),
}
FOCAL = {60: 1663, 15: 7292}  # pixels, in a window 1920 wide (look guide)
MIDDLES = [(a + b) / 2 for a, b in pairwise(LEAF_U)]
# How far behind what hides it a face is looked at. A roof that ends 3 cm inside a wall lies up to 0.13 m behind it along the slant of the sight line.
NEAREST, FARTHEST = 0.15, 6.0  # chosen; brief
STEP_TRIANGLES = 380  # in the 32 upright faces between door leaves and at the jambs, as built
BREAKS = ("leaves", "ellipse", "wedges", "yards", "glow", "band", "steps", "ribs")


def on_purpose(spot):
    """Whether a place lies in one of DASHES_LEFT: ranges of |u|, |v| and height."""
    return any(all(low <= x <= high for x, (low, high) in zip(map(abs, spot), box)) for box in DASHES_LEFT)


class Gates:
    def __init__(self, path):
        self.model = glb.Glb(path)
        self.report, self.probe = measure.Report(), measure.Probe(self.model)
        self.parts = measure.shells(self.model)
        self.names = [m["name"] for m in self.model.materials]

    def met(self, start, way):
        """The place a ray meets, the material there and the triangle; numbers out of reach where it meets nothing."""
        hit = self.probe.hit(start, way)
        return hit if hit else (np.full(3, -999.0), None, None)

    def down(self, u, v):
        return float(self.met((u, v, 60), (0, 0, -1))[0][2])

    def ahead(self, u, h, v, start=60):
        """What a level ray toward a front meets: |v|, material and triangle."""
        at, material, triangle = self.met((u, v * start, h), (0, -v, 0))
        return abs(float(at[1])), material, triangle

    def tone(self, triangle):
        return float(self.model.colours[triangle].mean())

    def is_made_of(self, name, got, wanted):
        self.report.near(f"{name}: {wanted}, found {got}", int(got == wanted), 1, 0)

    def extent(self):
        p = self.model.corners.reshape(-1, 3)
        # The canopy reaches 1.0 m out from the road side's wall, farther than the brief's 50.2.
        targets = (("u", 0, (-ANNEX_EDGE, ANNEX_WALL + CANOPY[2])), ("v", 1, (-HOOD_V[1], LAMP_V[1])), ("h", 2, (SKIRT, VAULT_CROWN)))
        for name, axis, (low, high) in targets:
            self.report.near(f"H1 lowest {name}", p[:, axis].min(), low, 0.05)
            self.report.near(f"H1 highest {name}", p[:, axis].max(), high, 0.05)

    def roofs(self):
        table = ((25, 24, 15.28), (10, 24, 12.40), (40, 24, 12.40), (24.85, 0, 12.26), (32, 0, 10.88), (0, 0, 9.72), (10, 5, 8.91))
        for a, b, height in (*table, (0, 25, 9.72), (47, 35, 10.08)):
            found = [self.down(u, v) for u in {a, -a} for v in {b, -b}]
            self.report.near(f"H2 roof at |u| {a}, |v| {b}, farthest of {len(found)}", max(found, key=lambda z: abs(z - height)), height, 0.05)

    def annexes(self):
        table = ((-48, (24,), 4.66), (-42, (0,), 4.16), (-42, (2.2,), 3.79), (-42, (6.3,), 5.63), (-42, (9.6,), 4.46))
        places = [(u, side * b, z) for u, (b,), z in table for side in ({1, -1} if b else {1})]
        for u, v, height in (*places, (38, 0, 5.16), (46, 9, 4.56), (47, 25, 4.74)):
            self.report.near(f"H3 annex roof at u {u}, v {v}", self.down(u, v), height, 0.05)
        for u, v in ((46, 0), (47, 17)):
            self.report.at_most(f"H3 yard at u {u}, v {v}: height over the ground", self.down(u, v), 0.0)

    def doors(self):
        for v in (-1, 1):
            for u in (-1, 1):
                found = [self.ahead(u * a, 4, v) for a in MIDDLES]
                worst = max((f[0] - b for f, b in zip(found, LEAF_V)), key=abs)
                self.report.near(f"H4 leaves at u {u}, v {v}: farthest from the table", worst, 0, 0.03)
                wanted = "door_red" if u < 0 and v < 0 else "wall_white"
                self.report.near(f"H4 leaves of {wanted} at u {u}, v {v}", sum(f[1] == wanted for f in found), 8, 0)
            for u in (-47, -2, 2, 47):
                self.report.near(f"H4 wall at u {u}, v {v}", self.ahead(u, 4, v)[0], FRONT_V, 0.03)

    def hoods(self):
        for v in (-1, 1):
            for b, height in ((34.0, 10.40), (35.4, 9.95)):
                self.report.near(f"H5 hood at u 0, v {v * b}", self.down(0, v * b), height, 0.03)
            for u in (-22, -2, 2, 22, -47, 47):
                # At 9.63 and not at the brief's 9.7, since the band over the walls is deeper than the brief had it.
                self.is_made_of(f"H5 height 9.63 at u {u}, v {v}", self.ahead(u, 9.63, v)[1], "trim_red" if abs(u) == 22 else "wall_white")

    def arcs(self):
        off, rims = [], {}
        for u in (-1, 1):
            for v in (-1, 1):
                skin = [(a, self.down(u * a, v * 24)) for a in np.linspace(5.6, 44.4, 24)]
                off.append(max((math.hypot(a - VAULT_MIDDLE, z - VAULT_LOW) - VAULT_RADIUS for a, z in skin), key=abs))
                self.report.near(f"H6 vault at u {u}, v {v}: farthest of 24 places from the arc", off[-1], 0, 0.02)
                for name, start, way in (("front", 60, -1), ("inner", 13.5, 1)):
                    rims[f"{name} rim at u {u}, v {v}"] = RIM_DEEP[-way], [self.rim((u, v), start, way, turn) for turn in (-0.36, 0.0, 0.36)]
        for name, (wanted, deep) in rims.items():
            self.report.near(f"H6 {name}: depth farthest from {wanted}, of 3", max(deep, key=lambda d: abs(d - wanted)), wanted, 0.03)

    def rim(self, sides, start, way, turn):
        """How deep the red band is on one spoke of an arch, seen level."""
        red = 0
        for depth in np.arange(-0.1, 0.8, 0.005):
            r = VAULT_RADIUS - depth
            spot = (sides[0] * (VAULT_MIDDLE + r * math.sin(turn)), sides[1] * start, VAULT_LOW + r * math.cos(turn))
            red += self.met(spot, (0, sides[1] * way, 0))[1] == "trim_red"
        return red * 0.005

    def pieces(self, material):
        """The separate faces or groups of faces of one material: the middle of each."""
        corners = self.model.corners[self.model.material == self.names.index(material)]
        groups = []
        for triangle in corners:
            keys = {tuple(p) for p in triangle.round(3)}
            near = [g for g in groups if g & keys]
            groups = [g for g in groups if not g & keys] + [keys.union(*near)]
        return [np.mean(list(g), axis=0) for g in groups]

    def counts(self):
        near, report = lambda name, got, target: report.near(f"H7 {name}", got, target, 0), self.report
        leaves = sum(abs(self.ahead(u * a, 4, v)[0] - b) < 0.03 for u in (-1, 1) for v in (-1, 1) for a, b in zip(MIDDLES, LEAF_V))
        seams = sum(self.tone(self.ahead(u * LEAF_U[4], 4, v)[2]) < 0.8 for u in (-1, 1) for v in (-1, 1))
        near("door leaves in their places", int(leaves), 32)
        near("lines between the two middle leaves", int(seams), 4)
        lenses = self.pieces("lamp_lens")
        near("lamps", len(lenses), 18)
        near("lamps on the south-east front", sum(bool(p[1] < 0) for p in lenses), 0)
        louvres = [all(self.ahead(u, h, v)[1] == "dark_gap" for h in (12.15, 13.05)) for u in (25.0, -25.0) for v in (-1, 1)]
        near("louvres in the south-east arches", louvres[0] + louvres[2], 2)
        near("louvres in the north-west arches", louvres[1] + louvres[3], 0)
        over_door = self.met((60, 25.8, 3.5), (-1, 0, 0))
        near("windows, with the pale one over the door", len(self.pieces("glass")) + int(abs(self.tone(over_door[2]) - 0.75) < 0.01), 18)
        near("wedges at the lean-tos", sum(self.down(u * 47, v * 33.5) > 5.3 for u in (-1, 1) for v in (-1, 1)), END_WEDGES)
        near("wedges behind the hoods", sum(self.down(2, v * 33.5) > 10.2 for v in (-1, 1)), 2)

    def foot_band(self):
        """H8: which walls have the red foot, by level rays 0.3 m up."""
        rays = {
            "trim_red": [((60, v), (-1, 0)) for v in (25.0, 34.5)] + [((u, 60), (0, -1)) for u in (47, -47)],
            "wall_white": [((-60, v), (1, 0)) for v in (-34.5, -24, 0, 24, 34.5)]
            + [((u, -60), (0, 1)) for u in (47, -47)]
            + [((60, v), (-1, 0)) for v in (-30, -10, 10)],
        }
        for wanted, seen in rays.items():
            for start, way in seen:
                self.is_made_of(f"H8 foot from u {start[0]}, v {start[1]}", self.met((*start, 0.3), (*way, 0))[1], wanted)

    def steps(self):
        """H9: the door steps and jambs are lit as the front they stand in, and nothing else is taken for one."""
        corners, normals, kinds = self.model.corners, self.model.normals, self.model.material
        found = [t for t in range(len(corners)) if is_door_step(corners[t], self.names[kinds[t]])]
        lit = sum(bool((normals[t][:, 1] * np.sign(corners[t][0, 1])).min() > 0.99) for t in found)
        self.report.near("H9 upright faces of door steps and jambs", len({(*corners[t][0, :1].round(2), corners[t][0, 1] > 0) for t in found}), 32, 0)
        self.report.near("H9 their triangles", len(found), STEP_TRIANGLES, 0)
        self.report.near("H9 triangles of them lit as their front", lit, STEP_TRIANGLES, 0)

    def standing(self):
        """No shape floats: every one has a corner under the ground or inside another shape."""
        loose = []
        for part in self.parts:
            own = self.model.corners[part["triangles"]].reshape(-1, 3)
            if own[:, 2].min() > SKIRT + 1 and not self.is_held(own, set(part["triangles"].tolist())):
                loose.append(own.mean(0).round(2).tolist())
        self.report.near("shapes that touch nothing", len(loose), 0, 0)
        if loose:
            self.report.note("what floats, first ten", loose[:10])

    def is_held(self, own, triangles):
        """Whether a ray from outside through one of a shape's corners has entered another shape before it."""
        middle = own.mean(0)
        for p in own:
            start = p + (middle - p) * 0.02
            entered = 0
            for way in ((0, 0, 1),):
                at = np.array(start, float)
                while True:
                    point, normal, triangle, _ = self.probe.tree.ray_cast(at.tolist(), way, 100.0)
                    if point is None:
                        break
                    entered += 0 if triangle in triangles else (1 if normal.z > 0 else -1)
                    at = np.array(point) + np.array(way) * 1e-4
            if entered > 0:
                return True
        return False

    def dashes(self):
        """Gate 3: upward faces whose hidden edge the app would draw through what stands before it (look guide, section 5)."""
        p = self.model.corners
        normals = normalised(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]))
        kinds, left = {}, 0
        for t in np.flatnonzero((normals[:, 2] > 0.02) & (p[:, :, 2].max(1) > 0.05)):
            spots = edge_spots(p[t], normals[t])
            for hangar, eyes in CAB.items():
                for found in (self.hidden(spots, normals[t], np.array(eye)) for eye in eyes):
                    if found:
                        key = self.names[self.model.material[t]], hangar, *np.round(p[t].mean(0)).astype(int).tolist()
                        kinds[key] = max(kinds.get(key, (0,)), found)
        for key, (over, angle, behind, spot) in sorted(kinds.items()):
            self.report.note(f"3 dash from cab {key}", [round(over, 2), round(angle, 4), round(behind, 2), spot])
            left += on_purpose(spot)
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
            limit = distance / (2 * FOCAL[60] * max(behind, 1e-6))
            if NEAREST < behind < FARTHEST and angle < limit:
                worst = max(worst or (0,), (limit / angle, angle, behind, spot.round(2).tolist()))
        return worst

    def paint(self):
        materials = self.model.materials
        self.report.near("4 obstruction_light", sum(m["name"] == "obstruction_light" for m in materials), 0, 0)
        self.report.at_most("largest vertex colour", self.model.colours.max(), 1.0)
        self.report.near("materials", len(materials), len(PAINTS), 0)
        for made in materials:
            _, rough, shine = PAINTS[made["name"]]
            specular = made.get("extensions", {}).get("KHR_materials_specular", {}).get("specularFactor", 1)
            found = made["pbrMetallicRoughness"]
            off = max(abs(found.get("roughnessFactor", 1) - rough), abs(specular - shine), found.get("metallicFactor", 1))
            self.report.near(f"{made['name']}: farthest from the brief's roughness and reflection, and from metallic 0", off, 0, 0.001)

    def glow(self):
        glows = lambda made: any(made.get("emissiveFactor", ())) or "emissiveTexture" in made
        lit = {m["name"]: m.get("emissiveFactor", (1, 1, 1)) for m in self.model.materials if glows(m)}
        self.report.near("4 materials that give light, beside lamp_lens", len(set(lit) - {"lamp_lens"}), 0, 0)
        level = lit.get("lamp_lens", (0, 0, 0))
        self.report.near("4 light of the lenses, farthest channel from the brief", max(np.abs(np.subtract(level, LAMP_GLOW))), 0, 0.005)

    def pictures(self):
        """Gate 2: an image that is alike in every row, or whose halves are each their own mirror image, holds no letter and no number."""
        self.report.near("images", len(self.model.images), 4, 0)
        for i, (wide, _) in enumerate(self.model.images):
            drawn = self.model.picture(i)
            rows = np.ptp(drawn, axis=0).max()
            halves = max(np.abs(half - half[:, ::-1]).max() for half in np.split(drawn, 2, axis=1))
            self.report.at_most(f"2 image {i}, {wide} px: farthest from a plain pattern, of 255", 255 * min(rows, halves), 2)


def edge_spots(corners, normal, spacing=1.0):
    """Points along a triangle's edges, a little inside it and off its surface."""
    middle, found = corners.mean(0), []
    for a, b in ((corners[i], corners[(i + 1) % 3]) for i in range(3)):
        steps = np.linspace(0, 1, int(np.linalg.norm(b - a) / spacing) + 2)[:, None]
        line = a + steps * (b - a)
        inward = middle - line
        found.append(line + inward * np.minimum(1, 0.002 / np.maximum(np.linalg.norm(inward, axis=1), 1e-9))[:, None] + 0.005 * normal)
    return np.concatenate(found)


def measure_hangar(path, out):
    gates = Gates(path)
    measure.standard(gates.report, gates.model, 40_000, megabytes=2, side=512, images=4, materials=8)
    checks = (gates.extent, gates.roofs, gates.annexes, gates.doors, gates.hoods, gates.arcs, gates.counts, gates.foot_band, gates.steps)
    for check in (*checks, gates.standing, gates.dashes, gates.paint, gates.glow, gates.pictures):
        check()
    measure.hidden_levels(gates.report, gates.model, LEVELS_LEFT)
    gates.report.write(out)
    return gates.report


# ================================================================ stills
def bearing(b):
    return views.turn_of(b, AXIS)


DAY, DUSK, FILM, FRONT, BEHIND = (bearing(190), 37), (bearing(255), 6), (bearing(240), 14), (bearing(150), 38), (bearing(205), 40)
TWIN = (0.0, -162.4, 0.0)  # hangar B in the frame of A (from the cab's two places in the brief)
TIMES = 2  # the photos are drawn so many times larger


def look(eye, target, view=60, size=(1600, 900), light=DAY):
    return {"eye": eye, "target": target, "view": view, "size": size, "light": light}


def solved(eye, turn, lens, light, *, shift=(0.0, 0.0), crop=None):
    """A photo's camera: yaw, pitch and roll in turn, focal length and picture size in lens."""
    (focal, size), larger = lens, lambda numbers: tuple(TIMES * n for n in numbers)
    view = views.photo(eye, *turn, focal * TIMES, larger(size), crop and larger(crop))
    return {**view, "shift": shift, "light": light}


def field(b, distance, height, view=15, aside=0.0):
    """From the airfield at a bearing and distance, the camera moved aside by some metres."""
    turn = math.radians(bearing(b))
    move = np.array([-math.sin(turn), math.cos(turn), 0]) * aside
    return {**look(views.at(b, distance, height, AXIS) + move, np.array([0, 0, 6]) + move, view, (1920, 1080)), "pair": True}


CAB_A, CAB_B, MIDDLE = CAB["A"][0], tuple(np.add(CAB["B"][0], TWIN)), (0, 0, 6)
VIEWS = {
    "T1_cab_60": {**look(CAB_A, MIDDLE, 60, (1920, 1080)), "pair": True},
    "T1_cab_15": {**look(CAB_A, MIDDLE, 15, (1920, 1080)), "pair": True},
    "T1_cab_15_dusk": {**look(CAB_A, MIDDLE, 15, (1920, 1080), DUSK), "pair": True},
    "T1_cab_B_15": {**look(CAB_B, tuple(np.add(MIDDLE, TWIN)), 15, (1920, 1080)), "pair": True},
    "T2_film": {
        **solved((-444.1, -462.3, 1.2), (13.56, 6.67, 1.83), (2046, (3840, 2160)), FILM, crop=(280, 1180, 1420, 1340)),
        "pair": True,
    },
    "T3_south_east": solved((86.28, -146.54, 3.37), (119.77, 4.07, 0.06), (1458.1, (1200, 800)), FRONT, crop=(0, 350, 1000, 560)),
    "T4_north_west": solved((74.03, 72.83, 1.62), (-126.79, 0.70, 1.20), (958.4, (1200, 800)), BEHIND, shift=(0.1152, 0.1368)),
    "T5_road_side": solved((109.09, 33.78, 2.53), (-151.50, 5.78, 0.11), (1102.0, (1200, 800)), BEHIND, shift=(0.0786, 0.0059)),
    "T6_300_5": field(192, 300, 5, 25),
    "T6_300_40": field(192, 300, 40, 25),
    "T6_300_40_aside": field(192, 300, 40, 25, 0.5),
    "T6_1000": field(195, 1000, 40),
    "T6_1000_aside": field(195, 1000, 40, 15, 0.5),
    "T6_3000": {**field(195, 3000, 40), "silhouette": True, "overcast": True},
    "T7_runway_side": look((-95, -20, 3), (-48, 2, 5), light=FILM),
    "T7_red_door": look((-22, -78, 3), (-15, -35, 6), light=FRONT),
    "T7_lamps": look((-20, 80, 3), (-10, 35, 6)),
    "T8_air": look((-120, -120, 90), (0, 0, 5)),
    "T8_plan": {"eye": (0, 0, 300), "yaw": bearing(0), "pitch": -90, "flat": 130, "size": (1600, 1600), "light": DAY},
    "J1_corner": look((-62, -44, 12), (-47, -34, 8), 50, light=FRONT),
    "J2_folds": look((-62, -30, 12), (-44, -12, 6), 60, light=FILM),
    "J3_yards": look((66, 6, 14), (45, 10, 3), 70, light=(bearing(100), 40)),
    "J4_hood_wedge": look((2, 18, 22), (3, 33, 10), 60, light=(bearing(300), 45)),
    "J5_hood_vault": look((38, 48, 14), (45, 34.5, 10), 50, light=(bearing(330), 40)),
    "J6_canopy": look((58, 31, 3.5), (50, 27.5, 2.2), 60, light=(bearing(60), 35)),
    "J7_lamp": look((6.6, 38.0, 8.9), (5.4, 35.5, 9.7), 45, light=(bearing(330), 40)),
    "J8_leaves": look((-30, -42, 6), (-34, -35, 8.5), 60, light=FRONT),
    "J9_vaults_meet": look((-3, 4, 18), (14, 16, 10), 65, light=(bearing(200), 50)),
}


def render(path, out, wanted):
    views.clear_scene()
    views.load(path)
    twins = []
    for item in [o for o in bpy.data.objects if o.type == "MESH"]:
        twin = item.copy()
        twin.location = TWIN
        bpy.context.scene.collection.objects.link(twin)
        twins.append(twin)
    land = views.ground()
    views.settings()
    for name in VIEWS if "all" in wanted else [v for v in VIEWS if any(v.startswith(w) for w in wanted)]:
        view = VIEWS[name]
        for twin in twins:
            twin.hide_render = not view.get("pair")
        land.hide_render = bool(view.get("silhouette"))  # the outline is judged alone
        views.still(out / f"{name}.png", view, DAY)


# ================================================================ the mod folder
def install(path):
    """Both hangars, one file."""
    for name, ((latitude, longitude), outline) in HANGARS.items():
        entry = {
            "id": f"north-field-hangar-{name}",
            "modelFile": path.name,
            "scale": 1,
            "position": {"lat": latitude, "lon": longitude, "height": 0, "rotation": AXIS},
            "replaces": [outline],
        }
        manifest.install(REPO / "scenery" / "KOAK", "KOAK", path, entry, version=VERSION)


def arguments():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--install", action="store_true")
    parser.add_argument("--views", default="")
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLB already in --out")
    parser.add_argument("--draft", action="store_true", help="end well though a measure fails, so that a builder sends the files back")
    parser.add_argument("--break", dest="broken", default="", help="build it wrong on purpose: " + ", ".join(BREAKS))
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    wanted.broken = set(filter(None, wanted.broken.split(",")))
    if wanted.broken - set(BREAKS):
        raise SystemExit(f"--break knows no {wanted.broken}")
    return wanted


def main():
    wanted = arguments()
    out = wanted.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    path = out / "north-field-hangar.glb"
    if not wanted.no_build:
        views.clear_scene()
        glb.export([build(wanted.broken)], path)
    report = measure_hangar(path, out / "north_field_hangar_measures.json")
    if wanted.views:
        render(path, out, wanted.views.split(","))
    if wanted.install:
        if report.failed or wanted.broken:
            raise SystemExit("not installed: a measure failed, or it was built wrong on purpose")
        install(path)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
