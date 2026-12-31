"""KSTS Butler Hangar: a wide, low arch of blue sheets, open at both ends, over nine steel trusses that stand off its wall.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    scripts/scenery/blender-job.ps1 scripts/scenery/ksts/butler_hangar.py --out .tmp/scenery/ksts-butler

    --out DIR      where the GLB, butler_hangar_measures.json and any stills go
    --views a,b    also render these stills, or "all"
    --install      also copy the GLB into the mod folder and put its entry in manifest.json
    --no-build     measure, render and install the GLB already in --out
    --draft        end well though a measure fails, so that a builder sends the files back
    --break X      build it wrong on purpose, to see a gate fail (BREAKS has the names)

How it is put together: the shell is one closed shape, the blue skin outside and the lining inside. Its edge strip belongs to it: before
each end the lining runs down on a slant to the strip's lower edge, so that nothing level lies hidden behind the strip. Each truss is an
upper chord from foot to foot, two lower chords that meet it under the ridge, bars that end inside both, and a plate over each point of
the lower chord where bars meet. Purlins run along the hall between lining and trusses, struts lean from the trusses to the two deep
purlins of each side, and lamps stand on the end trusses.

The light inside is vertex colour, since the app does not darken a hall by itself: each face of lining, steel and floor takes a tone from
its distance to the nearer open end and from the way it looks (inside_tone). Outside there is only the darkening at the ground.

Images, both drawn here: a relief tile of ribs, read by both skins, and a tile with a dark line for each rib, read by the outer skin alone.
Picture u runs along the hall, v along the arch.

Axes: metres, Z up. u is +X, along the ridge, bearing 89.25; v is +Y, north. Height 0, called h, is the floor.

Sources: sizes are from docs/modelling/briefs/ksts-hangars.md, "Butler Hangar". L is lidar, M a photo with a solved camera, F estimated
from a photo, S chosen by the brief because no source shows it. "Run 1" was measured for this script; "chosen" is chosen here.
"""

import argparse
import math
import sys
from itertools import pairwise
from pathlib import Path

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, measure, textures, views
from common.mesh import Solid, chain, ground_shade, normalised, to_object

AXIS = 89.25  # bearing of +u (L)
ENTRY = {
    "id": "butler-hangar",
    "modelFile": "butler-hangar.glb",
    "scale": 1,
    "position": {"lat": 38.5078245, "lon": -122.8019579, "height": 0, "rotation": AXIS},
    "replaces": ["way/493526818"],
}
VERSION = "1.2.1"
SKIRT = -5.0
STEP = 0.03  # undersides of other shapes end this much over the skirt's foot (chosen)

# ---------------------------------------------------------------- shell
END_U = 25.3  # L
PROFILE = (  # |v| and height of the outer skin (L, the median of the returns within 0.03 m)
    (0, 9.96), (3, 9.84), (5, 9.64), (7, 9.35), (9, 8.93), (11, 8.41), (13, 7.79), (15, 7.05), (16, 6.60), (17, 5.95), (17.5, 5.55),
    (18, 5.05), (18.5, 4.45), (19, 3.70), (19.25, 3.20), (19.5, 2.65), (19.75, 2.00), (20.05, 0),
)  # fmt: skip
STIFF = 0.06  # how much the curve through these points resists bending: it stays within 0.03 m of them (chosen)
SKIN = 0.12  # brief
FLAT_ARC, FLAT_PIECES, BEND_PIECES = 15.35, 15, 24  # arc from the ridge to |v| 15; pieces on either side of there, on each half (chosen)
STRIP_DEEP, STRIP_THICK, STRIP_SLANT = 0.33, 0.10, 0.60  # M; the length over which the lining runs down to it (chosen)
RIDGE_LINE = 0.30  # pale blue line along the ridge (F; its colour from the aerial photo of 2025)

# ---------------------------------------------------------------- the light inside (brief, "The light inside")
LIGHT_AT = (0.0, 3.0, 6.0, 12.0)  # distance from the nearer open end
LIGHT_SUNNY, LIGHT_OTHER = (0.80, 0.55, 0.29, 0.20), (1.0, 0.85, 0.72, 0.62)  # faces that look up or south, and all others
SUNNY = (0.2, 0.6)  # how far a normal leans up, less its lean to the north, or south: under the first no sunny face, over the second one
LIGHT_STEEL = (1.0, 0.85, 0.72, 0.29)  # steel that is not sunny: deep inside it stands dark before the lining (photos CC001 and CC005)
BEHIND = 0.90  # hidden faces close behind the blue, upper chords' backs and purlins' sides toward the foot: darker, they drew dots through it (app)
SHADE_ENDS = LIGHT_AT[1:]  # lining, floor and purlins are cut there

# ---------------------------------------------------------------- ribs
RIB, RIBS, TILE = 0.41, 16, 512  # metres from rib to rib (M), ribs in one tile, pixels
RIB_TILE = RIB * RIBS
RIB_SLOPE, RIB_LINE, RIB_DARK = 0.25, 0.06, 0.80  # steepest slope of the relief, width of the line, its part of the paint (brief)
RIB_SPOT = (0.25 / RIBS, 0.5)  # on a crest: flat, and without a line

# ---------------------------------------------------------------- trusses
TRUSS_U = tuple(-24.5 + 6.125 * k for k in range(9))  # L and M
LOWER = ((0, 9.50), (1.5, 8.65), (4.25, 8.09), (6.95, 7.47), (9.6, 6.58), (12.2, 5.72), (14.8, 4.78), (16.8, 3.33), (18.5, 1.33), (19.7, 0))
UPPER_DEPTH, UPPER = 0.34, 0.16  # its middle line inside the outer skin; its section (M)
CHORD = (0.20, 0.11)  # lower chord, along u and across (M, photos CC001 and CC003)
BAR = 0.08  # M, the same photos
FORKS, LOW_FORKS = (2.9, 5.8, 8.7, 11.5, 14.05, 16.85), (3.0, 1.35)  # A to F by |v|, G and H by height (M)
MIDDLES = (1.45, 4.3, 7.3, 10.1, 12.8, 15.4, 18.1)  # |v| of the upper ends of the middle bars (M)
APART_LOW, APART_HIGH = 0.15, 0.10  # bars end side by side along a chord, as on the real plates (M, photo CC003, run 1)
PAST_LOW, PAST_HIGH = {-1: 0.011, 0: -0.011, 1: 0.033}, {-1: -0.02, 0: 0.005, 1: 0.03}  # where bars toward ridge, middle and foot end (chosen)
PLATE, PLATED = (0.60, 0.28, 0.14), range(1, 9)  # along the chord, high, along the hall; the points that have one (M, photo CC003)
PLATE_OUT, PLATE_OUT_FIRST = 0.109, 0.151  # from the chord's middle line to the plate's middle, toward the roof, so that its lower edge stays
# inside the chord (M, CC003); at the first point the chord bends up on both sides, and the plate stands farther out (chosen)
LEVEL_BAR, LEVEL_IN = (7, 1), 0.10  # the bar to fork G is nearly level: 0.05 m farther out it drew dots through the blue at 1 km (app)
HINGE = 0.01  # half the gap between the two lower chords under the ridge (chosen)
FEET = (-0.4, -0.15)  # where upper and lower chords end: the lower would come out of the skirt farther down (brief; the second chosen)
CHORD_PIECES = (11, 12)  # pieces of the upper chord on the flat and in the bend, on each half (chosen)

# ---------------------------------------------------------------- along the hall
PURLIN_END = 24.65  # 0.65 m from the edge: closer, the level underside would show through the strip (chosen)
PURLIN_IN = 0.01  # how far the upper side runs into the lining (brief)
PURLIN, DEEP_PURLIN = (0.10, 0.18), (0.17, 0.27)  # width and depth: M, and F for those that carry struts (photo of December 2025, run 1)
PURLIN_EVERY, PURLINS, DEEP = 1.47, 15, (5, 11)  # along the arch from the ridge, on each side (M); the numbers of the deep ones
LOW_PURLIN, LOW_TURN = 15, math.radians(2)  # the lowest one's underside climbs inward by this much: at right angles it drew a line (app)
RIDGE_PAIR = 0.25  # either side of the ridge (M)
STRUT, STRUT_NODES = 0.15, {3: 5, 6: 11}  # F; the lower chord's points they start from, and the purlins they reach (M)
STRUT_OUT = 0.05  # their feet start this far over the chord's middle line, or a corner comes out under it (chosen)
STRUT_GAP = 0.15  # two struts meet in the middle of a bay (M, run 1), each this far short of it
LAMPS = ((-24.5, -5.55), (-24.5, 5.0), (24.5, -4.45), (24.5, 4.8))  # u and v (M, three photos within 0.15 m, run 1)
LAMP = (0.30, 0.35, 0.25)  # along u, along v and high; it stands on the chord (M, run 1; along u F)
LAMP_OVER = 0.011  # its foot follows the chord, this far over the middle line, inside the chord and clear of the bars' ends (chosen)

# ---------------------------------------------------------------- floor
FLOOR, FLOOR_FLAT, FLOOR_END = (0.25, 0.20), 15.0, 25.15  # height in the middle and at the ends (S)
RAMP_U, RAMP_DROP = 24.65, 0.25  # from there the floor runs down into the ground: an upright front drew a dark band (app)
FLOOR_V, KERB_V, KERB = 19.90, 19.40, 0.22  # its edge, 0.08 m behind the blue; the kerb climbs to it at 24 degrees, or it draws a line (app)

# ---------------------------------------------------------------- paints: colour, roughness, reflection (brief, "Materials")
MATERIALS = {
    "blue_ribbed": ("#6A97CC", 0.50, 1), "blue_plain": ("#6A97CC", 0.50, 1), "blue_pale": ("#8AB6E8", 0.50, 1),
    "lining": ("#C3C5C6", 0.65, 1),
    "steel": ("#A9ADAF", 0.60, 1), "floor_grey": ("#BDB8AE", 0.90, 1), "lamp_lens": ("#C3C5C6", 0.40, 1),
}  # fmt: skip
LEVELS_LEFT = (  # material, and between which heights
    ("steel", 2.9, 3.3),  # the nearly level bars from point 7 to fork G, 0.46 m behind the blue: the photos show them so
    ("steel", 2.0, 2.6),  # the lowest purlins' undersides, which nobody above them sees: turned farther, they drew dashes in the hall
)
UP, DOWN = np.array([0.0, 0.0, 1.0]), np.array([0.0, 0.0, -1.0])
BREAKS = ("trusses", "wall", "floor", "plates", "light")


# ================================================================ images and paints
def draw_ribs():
    """Upright ribs with flat crests. Each begins at mid-height: shrunk until a rib is two pixels wide the relief averages to flat."""
    wave = np.sin(2 * math.pi * RIBS * (np.arange(TILE) + 0.5) / TILE)
    relief = RIB_SLOPE / (2 * math.pi * RIBS) * np.clip(wave, -0.75, 0.75)
    return textures.normal_map(np.tile(relief, (TILE, 1)), 1, 1)


def draw_lines():
    """White, to be multiplied by the paint, with a darker line in the trough beside every rib."""
    pixel = RIB_TILE / TILE
    off = np.abs(((np.arange(TILE) + 0.5) / TILE * RIBS - 0.75 + 0.5) % 1 - 0.5) * RIB
    line = np.clip((RIB_LINE / 2 + pixel / 2 - off) / pixel, 0, 1)
    return np.tile(textures.to_srgb(1 - (1 - RIB_DARK) * line)[None, :, None], (TILE, 1, 3))


def make_materials():
    ribs = textures.image("ribs_relief", draw_ribs(), data=True)
    images = {"blue_ribbed": {"base": textures.image("ribs_colour", draw_lines()), "normal": ribs}, "lining": {"normal": ribs}}
    return {name: textures.material(name, tone, rough, reflection=shine, **images.get(name, {})) for name, (tone, rough, shine) in MATERIALS.items()}


NO_IMAGE = [name for name in MATERIALS if name not in ("blue_ribbed", "lining")]


# ================================================================ the light inside
def inside_tone(point, normal, material):
    """The part of its paint that a face in the hall shows, by its distance to the nearer open end and by the way it looks."""
    rows = (LIGHT_SUNNY, LIGHT_STEEL if material == "steel" else LIGHT_OTHER)
    sunny, other = (float(np.interp(END_U - abs(point[0]), LIGHT_AT, row)) for row in rows)
    part = float(np.interp(max(normal[2] - max(normal[1], 0), -normal[1]), SUNNY, (0, 1)))
    return other + part * (sunny - other)


def upper_tone(point, normal, material):
    """The same for an upper chord, but for its faces toward the lining."""
    beside = ARCH.s[np.argmin(np.linalg.norm(ARCH.line - point[1:], axis=1))]
    return BEHIND if -(normal[1:] @ ARCH.inward(beside)) > 0.9 else inside_tone(point, normal, material)


def purlin_tone(point, normal, _):
    """Purlins lie in the lining and take its tones, but for their sides toward the foot in the bend, seen only from the wall's foot."""
    toward_foot = min(-normal[2], normal[1] * math.copysign(1, point[1]))
    return BEHIND if toward_foot > 0.3 else inside_tone(point, normal, "lining")


def light_inside(solid):
    """Gives a finished shape that stands in the hall the light there, over the darkening at the ground it has already."""
    light = {"upper chord": upper_tone, "purlin": purlin_tone}.get(solid.name, inside_tone)
    solid.triangles = [
        (ids, material, uvs, normals, [tone * light(solid.points[i], n, material) for i, n, tone in zip(ids, normals, shades)])
        for ids, material, uvs, normals, shades in solid.triangles
    ]


# ================================================================ the curve
class Arch:
    """The outer skin's line seen from the end, measured along it from the ridge: s is negative on the south side."""

    def __init__(self, count=401):
        half = np.array(PROFILE, float)
        points = np.vstack([half[:0:-1] * (-1, 1), half])
        along = np.r_[0, np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))]
        along -= along[-1] / 2
        self.s = np.linspace(along[0], along[-1], count)
        step = self.s[1] - self.s[0]
        # A smooth line near the points: least squares, with a price on every change of bend.
        first = np.clip(((along - along[0]) / step).astype(int), 0, count - 2)
        part, row = (along - self.s[first]) / step, np.arange(len(points))
        near = np.zeros((len(points), count))
        near[row, first], near[row, first + 1] = 1 - part, part
        weight = np.ones((len(points), 1))
        weight[[0, -1]] = 100  # the feet stay where they are
        bend = np.diff(np.eye(count), 3, axis=0) * STIFF / step**3
        wanted = np.vstack([points * weight, np.zeros((len(bend), 2))])
        self.line = np.linalg.lstsq(np.vstack([near * weight, bend]), wanted, rcond=None)[0]
        way = normalised(np.gradient(self.line, axis=0))
        self.inner = np.column_stack([way[:, 1], -way[:, 0]])  # out of the outer skin into the hall
        self.half = self.s[-1]

    def _read(self, rows, s):
        return np.array([np.interp(s, self.s, rows[:, i]) for i in (0, 1)])

    def inward(self, s):
        return normalised(self._read(self.inner, s))

    def at(self, s, depth=0.0):
        """v and h of a place this deep inside the outer skin."""
        return self._read(self.line, s) + depth * self.inward(s)

    def where_v(self, v, depth):
        """The place on the north half, over the bend, where the line at this depth has this v."""
        half = self.s[self.s >= 0]
        return float(np.interp(v, [self.at(s, depth)[0] for s in half], half))

    def where_h(self, h, depth=0.0):
        """The place on the north half where the line at this depth has this height."""
        half = self.s[self.s >= 0]
        return float(np.interp(-h, [-self.at(s, depth)[1] for s in half], half))

    def stations(self, flat, bend, extra=()):
        """Places from one foot to the other: so many pieces on the flat and in the bend of each half, and some more."""
        half = np.r_[np.linspace(0, FLAT_ARC, flat + 1), np.linspace(FLAT_ARC, self.half, bend + 1)[1:]]
        half = [s for s in half if s == 0 or min((abs(s - e) for e in extra), default=1) > 0.05]  # no slivers beside the added ones
        half = np.array(sorted({*half, *extra, self.half}))
        return np.r_[-half[:0:-1], half]


ARCH = Arch()


def upright(place, u):
    """A point from v and h, at one u."""
    return np.array([u, place[0], place[1]])


# ================================================================ shell
def build_shell():
    """Outer skin, edge strips and lining as one closed shape, both feet carried down to the skirt."""
    stations = ARCH.stations(FLAT_PIECES, BEND_PIECES, (RIDGE_LINE / 2, *(ARCH.where_h(h) for h in (0.15, 0.30, 1.40))))
    solid = Solid("shell")
    strip, slant = END_U - STRIP_THICK, END_U - STRIP_THICK - STRIP_SLANT
    cuts = [END_U - d for d in SHADE_ENDS]
    inside = [(END_U, STRIP_DEEP), (strip, STRIP_DEEP), (slant, SKIN), *((u, SKIN) for u in cuts)]
    inside = [(-u, d) for u, d in inside] + inside[::-1]
    for one, two in pairwise(stations):
        ridge = abs(one + two) / 2 < RIDGE_LINE / 2
        _skin(solid, (one, two), ((-END_U, 0.0), (END_U, 0.0)), "blue_pale" if ridge else "blue_ribbed", -1)
        for before, after in pairwise(inside):
            _skin(solid, (one, two), (before, after), "lining" if before[1] == after[1] == SKIN else "blue_plain", 1)
        for side in (-1, 1):
            ring = [upright(ARCH.at(s, d), side * END_U) for s, d in ((one, 0), (two, 0), (two, STRIP_DEEP), (one, STRIP_DEEP))]
            solid.face(ring, "blue_plain", None, None, [ground_shade(p[2]) for p in ring], (side, 0, 0))
    for end in (stations[0], stations[-1]):
        _foot(solid, end, inside)
    return solid


def _skin(solid, places, columns, material, turn):
    """One face of the outer skin (turn -1) or of the inner one (1), between two places on the arch and two columns (u, depth)."""
    (u0, d0), (u1, d1) = columns
    lean = -(d1 - d0) / (u1 - u0)  # where the lining runs down to the strip it looks away from the end
    corners = [(places[0], u0, d0), (places[1], u0, d0), (places[1], u1, d1), (places[0], u1, d1)]
    points = [upright(ARCH.at(s, d), u) for s, u, d in corners]
    normals = [normalised(turn * np.array([lean, *ARCH.inward(s)])) for s, _, _ in corners]
    tones = [ground_shade(p[2]) * (inside_tone(p, n, material) if turn > 0 else 1) for p, n in zip(points, normals)]
    solid.face(points, material, [(u / RIB_TILE, s / RIB_TILE) for s, u, _ in corners], normals, tones, sum(normals))


def _foot(solid, end, inside):
    """The shell below the ground on one side: both skins go straight down, and a level face closes them."""
    away = math.copysign(1.0, end)
    outer = [upright(ARCH.at(end), u) for u in (-END_U, END_U)]
    inner = [upright(ARCH.at(end, d), u) for u, d in inside]
    low = lambda p: np.array([p[0], p[1], SKIRT])
    shade = lambda ring: [ground_shade(p[2]) for p in ring]
    for line, way, name in ((outer, away, "blue_ribbed"), (inner, -away, None)):
        for k, (a, b) in enumerate(pairwise(line)):
            level = inside[k][1] == inside[min(k + 1, len(inside) - 1)][1] == SKIN
            ring = [low(a), low(b), b, a]
            tones = [tone * (1 if name else inside_tone(p, (0, way, 0), "lining")) for p, tone in zip(ring, shade(ring))]
            spread = [(p[0] / RIB_TILE, (end + away * (b[2] - p[2])) / RIB_TILE) for p in ring]
            solid.face(ring, name or ("lining" if level else "blue_plain"), spread, None, tones, (0, way, 0))
    for a, b in ((outer[0], inner[0]), (outer[-1], inner[-1])):
        ring = [low(a), low(b), b, a]
        solid.face(ring, "blue_plain", None, None, shade(ring), (a[0], 0, 0))
    solid.strip([low(p) for p in outer], [low(p) for p in inner], "blue_ribbed", DOWN, uv=lambda p: RIB_SPOT, shade=lambda p: ground_shade(p[2]))


# ================================================================ bars
def bar(p, q, cuts, *, size, up=UP):
    """A straight closed bar whose middle line runs through p and q (as in KOAK's maintenance hangar).

    cuts holds a plane, as point and normal, for each of its ends. size is the section's side, or its width and height, where up says
    which way its height runs.
    """
    p, q = np.asarray(p, float), np.asarray(q, float)
    wide, high = (size, size) if np.isscalar(size) else size
    along = normalised(q - p)
    across = normalised(np.cross(along, up))
    top = np.cross(across, along)
    edges = [p + a * wide / 2 * across + b * high / 2 * top for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    reach = lambda edge, plane: float((np.asarray(plane[0], float) - edge) @ plane[1] / (along @ np.asarray(plane[1], float)))
    return chain("bar", [[edge + reach(edge, plane) * along for edge in edges] for plane in cuts], "steel")


def band(name, line, outs, size, u):
    """A closed chord along points (v, h). outs says at each of them which way its height runs, long enough to mitre the bend."""
    wide, high = size
    corners = ((-1, -1), (1, -1), (1, 1), (-1, 1))
    return chain(name, [[upright(p + b * high / 2 * o, u + a * wide / 2) for a, b in corners] for p, o in zip(line, outs)], "steel")


# ================================================================ trusses
def upper_chord(u):
    places = ARCH.stations(*CHORD_PIECES)
    line, outs = [ARCH.at(s, UPPER_DEPTH) for s in places], [-ARCH.inward(s) for s in places]
    feet = [np.array([p[0], FEET[0]]) for p in (line[0], line[-1])]
    side = np.array([1.0, 0.0])
    return band("upper chord", [feet[0], *line, feet[1]], [-side, *outs, side], (UPPER, UPPER), u)


def lower_ways():
    """The direction of each straight piece of the lower chord, from the ridge to the foot."""
    return [normalised(np.subtract(b, a)) for a, b in pairwise(LOWER)]


def lower_chord(u, side):
    ways = lower_ways()
    ups = [np.array([-w[1], w[0]]) for w in ways]
    line = [np.array(p, float) for p in LOWER]
    outs = [(a + b) / (1 + a @ b) for a, b in pairwise(ups)]
    # Under the ridge it is cut upright, at the foot level.
    line[0], line[-1] = line[0] + ways[0] * HINGE / ways[0][0], line[-1] + ways[-1] * FEET[1] / ways[-1][1]
    outs = [np.array([0, 1 / ways[0][0]]), *outs, np.array([-1 / ways[-1][1], 0])]
    turn = np.array([side, 1])
    return band("lower chord", [p * turn for p in line], [o * turn for o in outs], CHORD, u)


def web():
    """The bars of one half of a truss, north side: for each its lower and its upper end as (place, the way out of the chord there).

    Bars that share a point of a chord end beside each other and at different depths, so that no two ends lie in one plane.
    """
    ways = lower_ways()
    middles = [ARCH.where_v(v, UPPER_DEPTH) for v in MIDDLES]
    forks = [ARCH.where_v(v, UPPER_DEPTH) for v in FORKS] + [ARCH.where_h(h, UPPER_DEPTH) for h in LOW_FORKS]
    found = []

    def add(point, top, turn):
        """turn: -1 for a bar toward the ridge, 1 toward the foot, 0 for a middle one."""
        way = normalised(ways[point - 1] * (turn <= 0) + ways[point] * (turn >= 0))
        out = -ARCH.inward(top)
        along = np.array([out[1], -out[0]])
        foot, head = np.array(LOWER[point], float) + turn * APART_LOW * way, ARCH.at(top, UPPER_DEPTH) - turn * APART_HIGH * along
        up = np.array([-way[1], way[0]])
        found.append(((foot + PAST_LOW[turn] * up, up), (head + (PAST_HIGH[turn] - LEVEL_IN * ((point, turn) == LEVEL_BAR)) * out, out)))

    for point in range(1, 9):
        if point > 1:
            add(point, forks[point - 2], -1)
        if point < 8:
            add(point, middles[point - 1], 0)
        add(point, forks[point - 1], 1)
    return found


def build_trusses(places):
    made, bars = [], web()
    for u in places:
        made += [upper_chord(u), lower_chord(u, 1), lower_chord(u, -1)]
        for side in (1, -1):
            turn = np.array([side, 1])
            for ends in bars:
                low, high = ((upright(p * turn, u), upright(o * turn, 0)) for p, o in ends)
                made.append(bar(low[0], high[0], (low, high), size=BAR, up=(1, 0, 0)))
    return made


def lower_turn(point):
    """The lower chord's mean direction at one of its points, toward the foot, and the way from there to the roof."""
    along = normalised(np.add(*lower_ways()[point - 1 : point + 1]))
    return along, np.array([-along[1], along[0]])


def plate_ends(point):
    """The lower and the upper corner of a plate at each of its ends, as (v, h) on the north side."""
    (long, high, _), (along, up) = PLATE, lower_turn(point)
    middle = np.array(LOWER[point], float) + (PLATE_OUT_FIRST if point == 1 else PLATE_OUT) * up
    return [[middle + e * long / 2 * along + b * high / 2 * up for b in (-1, 1)] for e in (-1, 1)]


def build_plates(places):
    """A flat box at each lower point where bars meet, on the chord's side toward the roof, turned to its mean direction there."""
    thick, made = PLATE[2], []
    for u in places:
        for side in (1, -1):
            turn = np.array([side, 1])
            for point in PLATED:
                corners = [((-1, low), (1, low), (1, top), (-1, top)) for low, top in plate_ends(point)]
                rings = [[upright(p * turn, u + a * thick / 2) for a, p in ring] for ring in corners]
                made.append(chain("plate", rings, "steel"))
    return made


# ================================================================ along the hall
def build_purlins():
    cuts = [PURLIN_END, *(END_U - d for d in SHADE_ENDS)]
    cuts = [-u for u in cuts] + cuts[::-1]
    made = []
    for k in range(PURLINS + 1):
        (wide, deep), s = DEEP_PURLIN if k in DEEP else PURLIN, k * PURLIN_EVERY or RIDGE_PAIR
        for side in (1, -1):
            into = ARCH.inward(side * s)
            along, top = np.array([into[1], -into[0]]), ARCH.at(side * s) + (SKIN - PURLIN_IN) * into
            more = deep * math.tan(math.asin(-into[1]) + LOW_TURN) if k == LOW_PURLIN else 0.0  # wider at its foot in the lining
            half = {(-side, 0): wide / 2 + more}
            ring = [top + a * half.get((a, b), wide / 2) * along + b * deep * into for a, b in ((-1, 0), (1, 0), (1, 1), (-1, 1))]
            made.append(chain("purlin", [[upright(p, u) for p in ring] for u in cuts], "steel"))
    return made


def build_struts(places):
    """From two points of each lower chord to the deep purlin over it, meeting the next truss's strut in the middle of the bay."""
    made = []
    for one, two in pairwise(places):
        middle = (one + two) / 2
        for start, way in ((one, 1), (two, -1)):
            for node, purlin in STRUT_NODES.items():
                for side in (1, -1):
                    s = side * purlin * PURLIN_EVERY
                    into, head = ARCH.inward(s), ARCH.at(s, SKIN + DEEP_PURLIN[1] / 2)
                    foot = upright((np.array(LOWER[node]) + STRUT_OUT * lower_turn(node)[1]) * (side, 1), start)
                    end = head + (way > 0) * 0.03 * into  # one a little lower: their ends would lie in one plane
                    planes = ((foot + [way * 0.02, 0, 0], (1.0, 0, 0)), (upright(end, 0), upright(into, 0)))
                    made.append(bar(foot, upright(head, middle - way * STRUT_GAP), planes, size=STRUT))
    return made


def build_lamps():
    """Boxes that stand on the lower chords of the end trusses, their foot in the chord, their lens toward the open end."""
    made, (deep, wide, high) = [], LAMP
    for u, v in LAMPS:
        solid, sides = Solid("lamp"), (v - wide / 2, v + wide / 2)
        feet = [float(np.interp(abs(side), *zip(*LOWER))) + LAMP_OVER for side in sides]
        section = [*zip(sides, feet), (sides[1], max(feet) + high), (sides[0], max(feet) + high)]
        near, far = ([upright(p, u + end * deep / 2) for p in section] for end in (-1, 1))
        for i, facing in enumerate((DOWN, (0, 1, 0), UP, (0, -1, 0))):
            j = (i + 1) % 4
            solid.face([near[i], near[j], far[j], far[i]], "steel", facing=facing)
        for ring, way in ((near, -1), (far, 1)):
            solid.face(ring, "lamp_lens" if way * u > 0 else "steel", facing=(way, 0, 0))
        made.append(solid)
    return made


# ================================================================ floor
def floor_height(u, v):
    middle = float(np.interp(abs(u), (FLOOR_FLAT, FLOOR_END), FLOOR))
    middle -= RAMP_DROP * max(abs(u) - RAMP_U, 0) / (FLOOR_END - RAMP_U)
    return middle + KERB * max(abs(v) - KERB_V, 0) / (FLOOR_V - KERB_V)


def build_floor():
    """A slab between the lining's feet, its ends sloping into the ground and running down from there as the skirt."""
    solid, foot = Solid("floor"), SKIRT + STEP
    us = [FLOOR_END, RAMP_U, *(END_U - d for d in SHADE_ENDS), FLOOR_FLAT]
    us = sorted({*us, *(-u for u in us)})
    vs = (-FLOOR_V, -KERB_V, KERB_V, FLOOR_V)
    top, low = (lambda u, v: (u, v, floor_height(u, v))), (lambda u, v: (u, v, foot))
    for u0, u1 in pairwise(us):
        for v0, v1 in pairwise(vs):
            for at, facing in ((top, UP), (low, DOWN)):
                solid.face([at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)], "floor_grey", facing=facing)
        for v in (vs[0], vs[-1]):
            solid.face([low(u0, v), low(u1, v), top(u1, v), top(u0, v)], "floor_grey", facing=(0, v, 0))
    for u in (us[0], us[-1]):
        for v0, v1 in pairwise(vs):
            solid.face([low(u, v0), low(u, v1), top(u, v1), top(u, v0)], "floor_grey", facing=(u, 0, 0))
    return solid


def end_wall():
    """The wall that is not there: gate GB3 has to see it."""
    ring = [(-19, 0), (19, 0), (12, 7.5), (-12, 7.5)]
    return chain("wall", [[upright(p, u) for p in ring] for u in (24.0, 24.2)], "lining")


def build(broken):
    places = tuple(np.linspace(-24.5, 24.5, 10)) if broken == "trusses" else TRUSS_U
    parts = {
        "trusses": build_trusses(places), "plates": build_plates(places[1:] if broken == "plates" else places), "purlins": build_purlins(),
        "struts": build_struts(places), "lamps": build_lamps(), "floor": [] if broken == "floor" else [build_floor()],
        "wall": [end_wall()] if broken == "wall" else [],
    }  # fmt: skip
    for solid in (s for solids in parts.values() for s in solids if broken != "light"):
        light_inside(solid)
    parts["shell with its strips"] = [build_shell()]
    for name, solids in parts.items():
        print(f"TRIANGLES {name}: {sum(len(s.triangles) for s in solids)}")
    solids = [s for solids in parts.values() for s in solids]
    if max(max(t[4]) for s in solids for t in s.triangles) > 1:
        raise ValueError("a tone over 1: the file would cut it to 1")
    return to_object("butler_hangar", solids, make_materials())


# ================================================================ gates (brief, "Gates")
BESIDE_PLATE = (PLATE[2] + CHORD[0]) / 4  # from a truss's middle to where the lower chord shows beside its plates


def chroma(picture):
    """C* of every pixel of a picture in sRGB, from 0 to 1."""
    to_white = np.array([[0.4339, 0.3762, 0.1899], [0.2126, 0.7152, 0.0722], [0.0178, 0.1095, 0.8727]])  # XYZ over that of D65
    x, y, z = np.moveaxis(np.cbrt(textures.to_linear(picture) @ to_white.T), -1, 0)
    return np.hypot(500 * (x - y), 200 * (y - z))


class Gates:
    def __init__(self, path):
        self.model = glb.Glb(path)
        self.report, self.probe, self.look = measure.Report(), measure.Probe(self.model), measure.Look(self.model)
        self.parts = measure.shells(self.model)
        p = self.model.corners
        self.unit = normalised(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]))
        self.boxes = [(q.min(0), q.max(0)) for q in (p[part["triangles"]].reshape(-1, 3) for part in self.parts)]

    def meets(self, name, ray, way, wanted):
        """That a ray's first face lies at the height it should: height, how near, and the material or None."""
        height, near, material = wanted
        hit = self.probe.hit(ray, way)
        self.report.near(name, hit[0][2] if hit else -99.0, height, near)
        if material:
            self.report.near(f"{name}: meets {hit and hit[1]}, has to meet {material}", int(bool(hit) and hit[1] == material), 1, 0)

    def extent(self):
        p = self.model.corners.reshape(-1, 3)
        for axis, low, high, (least, most) in zip("uvh", p.min(0), p.max(0), ((-END_U, END_U), (-20.05, 20.05), (SKIRT, 9.96))):
            self.report.near(f"GB1 {axis} from", low, least, 0.02)
            self.report.near(f"GB1 {axis} to", high, most, 0.02)

    def skins(self):
        table = dict(PROFILE)
        for u in (-20, 0, 20):
            for v in (5, 9, 13, 16, 18, 19.5):
                for side in (1, -1):
                    self.meets(f"GB2 outer skin at u {u}, v {side * v}, looking down", (u, side * v, 30), DOWN, (table[v], 0.04, "blue_ribbed"))
        over = float(self.probe.hit((3, 2, 30), DOWN)[0][2])
        self.meets("GB8 lining at u 3, v 2, looking up", (3, 2, 5), UP, (over - SKIN, 0.01, "lining"))
        inner = self.model.material == self.model.material_named("lining")
        to_middle = np.array([0, 0, 2.0]) - self.model.corners[inner].mean(1)
        turned = (self.unit[inner][:, 1:] * to_middle[:, 1:]).sum(1) <= 0
        self.report.near("GB8 faces of the lining that do not look inward", int(turned.sum()), 0, 0)

    def open_ends(self):
        for v, h in ((0, 5), (10, 3), (-14, 2.5)):
            hit = self.probe.hit((-40, v, h), (1, 0, 0), 80.0)
            self.report.near(f"GB3 open at v {v}, h {h}: meets {hit and hit[1]}", int(hit is None), 1, 0)

    def trusses(self):
        """Every closed shape of steel along a level ray, by where the ray goes in and comes out."""
        found = []
        for part in self.parts:
            corners = self.model.corners[part["triangles"]].reshape(-1, 3)
            tree = BVHTree.FromPolygons(corners.tolist(), np.arange(len(corners)).reshape(-1, 3).tolist())
            first, last = (tree.ray_cast(Vector((x, 13.5, 5.25)), Vector((way, 0, 0)))[0] for x, way in ((-40, 1), (40, -1)))
            if first is not None:
                found.append((first.x + last.x) / 2)
        self.report.near("GB4 closed shapes along the ray at v 13.5, h 5.25", len(found), len(TRUSS_U), 0)
        off = max((min(abs(u - t) for u in found) for t in TRUSS_U), default=99.0) if found else 99.0
        self.report.near("GB4 trusses, farthest from its place", off, 0, 0.02)
        for v, h in LOWER[2], LOWER[4], LOWER[6], LOWER[7]:
            for side in (1, -1):
                start = (6.125 + BESIDE_PLATE, side * v, 0.5)
                self.meets(f"GB5 lower chord at v {side * v}, looking up beside the plate", start, UP, (h - 0.07, 0.05, "steel"))

    def counts(self):
        size = np.array([high - low for low, high in self.boxes])
        middle = np.array([(low + high) / 2 for low, high in self.boxes])
        faces = np.array([len(part["triangles"]) for part in self.parts])
        long = size[:, 0] > 40
        lamps = {i for i, part in enumerate(self.parts) if (self.model.material[part["triangles"]] == self.model.material_named("lamp_lens")).any()}
        thin = np.array([i not in lamps for i in range(len(faces))]) & (faces == 12)
        bars, struts, plates = thin & (size[:, 0] < BAR + 0.01), thin & (size[:, 0] > 2), thin & (np.abs(size[:, 0] - PLATE[2]) < 0.005)
        found = {
            "plates": (int(plates.sum()), 144),
            "web bars": (int(bars.sum()), 396), "upper chords": (int((~long & (size[:, 1] > 38)).sum()), 9),
            "lower chords": (int((~long & (size[:, 1] > 19) & (size[:, 1] < 21)).sum()), 18),
            "purlins": (int((long & (size[:, 1] < 1)).sum()), 32), "struts": (int(struts.sum()), 64), "lamp boxes": (len(lamps), 4),
            "all closed shapes": (len(faces), 396 + 144 + 9 + 18 + 32 + 64 + 4 + 2),
        }  # fmt: skip
        for name, (value, wanted) in found.items():
            self.report.near(f"GB6 {name}", value, wanted, 0)
        for u in TRUSS_U:
            here = np.abs(middle[:, 0] - u) < 0.02
            self.report.near(f"GB6 web bars of the truss at u {u}", int((bars & here).sum()), 44, 0)
            self.report.near(f"GB6 plates of the truss at u {u}", int((plates & here).sum()), 16, 0)
        self.plates(np.flatnonzero(plates), middle)
        self.under()
        for one, two in pairwise(TRUSS_U):
            within = struts & (middle[:, 0] > one) & (middle[:, 0] < two)
            self.report.near(f"GB6 struts of the bay at u {(one + two) / 2}", int(within.sum()), 8, 0)

    def plates(self, found, middle):
        """How far each plate stands from its point, and how near the lining its corners come."""
        places = [np.mean(plate_ends(k), axis=(0, 1)) for k in PLATED]
        wanted = np.array([(u, side * v, h) for u in TRUSS_U for side in (1, -1) for v, h in places])
        off = np.linalg.norm(middle[found][:, None] - wanted[None], axis=2)
        self.report.at_most("GB6 plates, farthest from its place over its point on the chord", float(off.min(1).max()) if len(found) else 99.0, 0.005)
        lining = self.model.corners[self.model.material == self.model.material_named("lining")].reshape(-1, 3)
        tree = BVHTree.FromPolygons(lining.tolist(), np.arange(len(lining)).reshape(-1, 3).tolist())
        corners = np.concatenate([self.model.corners[self.parts[i]["triangles"]].reshape(-1, 3) for i in found] or [lining[:1]])
        self.report.at_least("GB6 plates, nearest corner to the lining", min(tree.find_nearest(Vector(p))[3] for p in corners), 0.02)

    def under(self):
        """That every plate's lower edge lies inside the chord: a ray from under its corners has to meet the chord before that."""
        out = []
        for u, side, point in ((u, side, point) for u in TRUSS_U for side in (1, -1) for point in PLATED):
            turn, up = np.array([side, 1]), lower_turn(point)[1]
            for low, _ in plate_ends(point):
                start = upright((low - 0.3 * up) * turn, u)
                hit = self.probe.hit(start, upright(up * turn, 0))
                if not hit or np.linalg.norm(hit[0] - start) > 0.299:
                    out.append((u, side * point))
        self.report.near(f"GB6 plates' ends that come out under the chord (u, point): {out[:4]}", len(out), 0, 0)

    def tone(self, start, way):
        """The part of its paint that the first face along a ray shows, and that paint's name."""
        hit = self.probe.hit(start, way)
        if not hit:
            return -1.0, None
        return float(np.mean(self.look.base(hit) / textures.to_linear(textures.rgb(MATERIALS[hit[1]][0])))), hit[1]

    def light(self):
        """GB9 beside the truss and between the ridge purlins, since over u 0 stands the middle truss, and on that truss's lower chord."""
        for name, start, way, wanted in (
            ("floor at u 1", (1, 0, 1), DOWN, 0.20), ("lining at u 1, v 0", (1, 0, 5), UP, 0.62),
            ("floor 0.3 m from the end", (25, 0, 1), DOWN, 0.775), ("lining's end piece 0.3 m from the end, v 0", (25, 0, 5), UP, 0.985),
            ("north side's lining at u 1, h 3", (1, 15, 3), (0, 1, 0), 0.20),
            ("south side's lining at u 1, h 3", (1, -15, 3), (0, -1, 0), 0.62),
            ("middle truss at v 13.5, h 5.25", (-3, 13.5, 5.25), (1, 0, 0), 0.29),
        ):  # fmt: skip
            value, paint = self.tone(start, way)
            self.report.near(f"GB9 tone of the {name}: {paint}", value, wanted, 0.012)
        self.report.at_most("GB9 highest vertex colour", float(self.model.colours.max()), 1)

    def paint(self):
        """Gates 3 and GB10, and each paint's numbers: nothing glows, no picture holds colour or anything but straight lines."""
        found = {made["name"]: made for made in self.model.materials}
        self.report.near("paints of the brief that no face wears", len(MATERIALS.keys() - found.keys()), 0, 0)
        for name in MATERIALS.keys() & found.keys():
            (colour, rough, shine), made = MATERIALS[name], found[name]
            glows = "emissiveTexture" in made or any(made.get("emissiveFactor", (0, 0, 0)))
            self.report.near(f"GB10 {name}: glows", int(glows), 0, 0)
            paint, specular = made["pbrMetallicRoughness"], made.get("extensions", {}).get("KHR_materials_specular", {})
            mirrored = specular.get("specularFactor", 1) * specular.get("specularColorFactor", (1, 1, 1))[0]
            self.report.near(f"{name}: roughness", paint.get("roughnessFactor", 1), rough, 0.001)
            self.report.near(f"{name}: metallic", paint.get("metallicFactor", 1), 0, 0)
            self.report.near(f"{name}: reflection", mirrored, shine, 0.01)
            off = np.abs(np.array(paint.get("baseColorFactor", (1, 1, 1, 1))[:3]) - textures.to_linear(textures.rgb(colour))).max()
            self.report.at_most(f"{name}: farthest channel from its colour, linear", float(off), 0.004)
        for i in range(len(self.model.images)):
            differ = float(np.ptp(self.model.picture(i), axis=0).max())
            self.report.at_most(f"gate 3 image {i}: how far its rows differ, so that it can hold no letter", differ, 0.01)
        paints = [made["pbrMetallicRoughness"] for made in self.model.materials]
        for source in {self.model.json["textures"][p["baseColorTexture"]["index"]]["source"] for p in paints if "baseColorTexture" in p}:
            self.report.at_most(f"gate 3 colour image {source}: highest chroma", float(chroma(self.model.picture(source)).max()), 15)

    def floor(self):
        for u, v, h in ((0, 0, 0.25), (0, 10, 0.25), (0, -18, 0.25), (24.5, 0, 0.203)):
            self.meets(f"GB7 floor at u {u}, v {v}, looking down", (u, v, 1), DOWN, (h, 0.01, "floor_grey"))

    def photos(self):
        """The underside of lower chords as it stands in the file, on the pixels where the solved photos show their middle line."""
        for name, (u, v, h), wanted, allowed in PHOTO_CHECKS:
            hit = self.probe.hit((u + BESIDE_PLATE, v, 0.5), UP)
            place = np.array([u, v, (hit[0][2] if hit else -99) + 0.07])
            found = pixel(VIEWS[name], place)
            off = math.dist(found, np.array(wanted) * PHOTO_SCALE.get(name, 1)) / PHOTO_SCALE.get(name, 1)
            self.report.at_most(f"photo {name}, u {u}, v {v}, h {h}: pixels off {wanted}", off, allowed)

    def standing(self):
        """That every piece hangs together with one that stands in the ground, within 1 mm."""
        pieces = [self.model.corners[p["triangles"]].reshape(-1, 3) for p in self.parts]
        trees = [BVHTree.FromPolygons(q.tolist(), np.arange(len(q)).reshape(-1, 3).tolist()) for q in pieces]
        low, high = np.array([b[0] for b in self.boxes]) - 0.001, np.array([b[1] for b in self.boxes]) + 0.001
        near = lambda i, j: any(trees[j].find_nearest(Vector(p), 0.001)[0] for p in pieces[i])
        touches = lambda i, j: bool(trees[i].overlap(trees[j])) or near(i, j) or near(j, i)
        held, front = set(), {i for i in range(len(pieces)) if low[i][2] < -2}
        while front:
            i = front.pop()
            held.add(i)
            beside = set(np.flatnonzero(((low <= high[i]) & (high >= low[i])).all(1)).tolist()) - held - front
            front |= {j for j in beside if touches(i, j)}
        loose = [np.round(q.mean(0), 2).tolist() for i, q in enumerate(pieces) if i not in held]
        self.report.near(f"GB6 pieces that hang in the air: {loose[:8]}", len(loose), 0, 0)


def pixel(view, point):
    """Where a place falls in a solved photo, in pixels from its left and its top."""
    (wide, high), yaw, pitch, roll = view["size"], *(math.radians(view[k]) for k in ("yaw", "pitch", "roll"))
    ahead = np.array([math.cos(pitch) * math.cos(yaw), math.cos(pitch) * math.sin(yaw), math.sin(pitch)])
    right = normalised(np.cross(ahead, UP))
    up = np.cross(right, ahead)
    right, up = right * math.cos(roll) + up * math.sin(roll), up * math.cos(roll) - right * math.sin(roll)
    way, focal = np.asarray(point, float) - view["eye"], wide / 2 / math.tan(math.radians(view["view"]) / 2)
    return np.array([wide / 2, high / 2]) + focal * np.array([way @ right, -(way @ up)]) / (way @ ahead)


def measure_hangar(path, out):
    gates = Gates(path)
    measure.standard(gates.report, gates.model, 40_000, megabytes=2, side=512, images=2, materials=7)
    for check in (gates.extent, gates.skins, gates.open_ends, gates.trusses, gates.counts, gates.floor, gates.light, gates.paint):
        check()
    gates.photos()
    gates.standing()
    measure.hidden_levels(gates.report, gates.model, LEVELS_LEFT)
    gates.report.write(out)
    return gates.report


# ================================================================ stills (brief, "Stills")
def sun(bearing, height):
    return views.turn_of(bearing, AXIS), height


NOON, NORTH_WEST, EAST = sun(190, 45), sun(300, 35), sun(100, 35)
CAB, SCREEN = (-304.5, 233.2, 19.61), (1920, 1080)
PHOTO_SCALE = {"b3_through": 0.5}  # drawn at half the photo's size


def near(eye, target, view=60, light=NOON, size=(1600, 1000)):
    return {"eye": eye, "target": target, "view": view, "size": size, "light": light, "exposure": -0.7}


def solved(eye, turn, focal, size, *, crop=None, scale=1.0, exposure=0.0):
    crop = crop and tuple(c * scale for c in crop)
    view = views.photo(eye, *turn, focal * scale, tuple(round(s * scale) for s in size), crop)
    return {**view, "overcast": True, "exposure": exposure}


VIEWS = {
    "b1_cab_60": near(CAB, (-10, 5, 4), size=SCREEN),
    "b1_cab_15": near(CAB, (-10, 5, 4), 15, size=SCREEN),
    "b2_east_end": solved((91.77, 4.92, 0.67), (183.43, 2.43, 0.47), 2649, (2000, 656)),
    "b3_through": solved((27.50, 3.36, 1.56), (185.39, 19.37, 1.46), 2999, (4032, 3024), scale=0.5, exposure=2.5),
    "b4_drone": solved((317.96, -93.60, 16.49), (163.09, -1.20, 0.19), 19881, (3900, 2490), crop=(200, 1100, 3600, 1800)),
    "b5_west_end": near((-60, 40, 25), (-20, 0, 4), light=NORTH_WEST),
    "b6_plan": {"eye": (0, 0, 300), "yaw": 90, "pitch": -90, "flat": 70, "size": (1600, 1600), "light": NOON, "exposure": -0.7},
    "b7_lane": near((-200, -3, 5), (0, 0, 5), 25, size=(1920, 800)),
    "b7_3km": {**near(tuple(views.at(270, 3000, 40, AXIS)), (0, 0, 5), 5, size=(1920, 800)), "silhouette": True},
    "c_edge": near((31, -20, 4), (24.5, -16.5, 6), 50, EAST),
    "c_edge_inside": near((20.5, -12, 3.5), (25.2, -17, 6.4), 60, NORTH_WEST),
    "c_ridge": near((21, 2.5, 6.5), (24.5, 0, 9.4), 60, EAST),
    "c_node": near((21.5, 5, 5), (18.4, 7, 7.9), 60, EAST),
    "c_plates": near((19.5, 13, 2), (18.4, 16.2, 4), 60, EAST),
    "c_struts": near((12, 2, 3), (15.3, 7.2, 8.5), 60, EAST),
    "c_foot": near((20, 13, 1.7), (18.4, 19, 1.6), 70, EAST),
    "c_foot_outside": near((-33, 26, 2), (-25, 19.8, 1.5), 60, NORTH_WEST),
    "c_lamp": near((27.5, 3.2, 7.5), (24.5, 4.8, 8.1), 40, EAST),
    "c_inside": near((-26, 0, 1.7), (0, 0, 5), 80, EAST),
}  # fmt: skip
PHOTO_CHECKS = (  # still, place on a lower chord, its pixel in the photo, how far off it may be: twice the camera's own error
    ("b2_east_end", (24.5, -14.8, 4.78), (398, 275), 7.6), ("b2_east_end", (24.5, 14.8, 4.78), (1552, 281), 7.6),
    ("b2_east_end", (-24.5, -14.8, 4.78), (712, 343), 7.6), ("b2_east_end", (-24.5, 14.8, 4.78), (1388, 350), 7.6),
    ("b3_through", (-24.5, -14.8, 4.78), (1221, 2347), 28), ("b3_through", (-24.5, 14.8, 4.78), (2992, 2378), 28),
    ("b3_through", (18.375, 4.25, 8.09), (2516, 615), 28), ("b3_through", (18.375, 6.95, 7.47), (3336, 776), 28),
    ("b4_drone", (24.5, -1.5, 8.65), (2130, 1333), 12), ("b4_drone", (24.5, 1.5, 8.65), (2310, 1333), 12),
    ("b4_drone", (24.5, -14.8, 4.78), (1298, 1590), 12), ("b4_drone", (24.5, 14.8, 4.78), (3119, 1575), 12),
    ("b4_drone", (-24.5, 14.8, 4.78), (2170, 1472), 12), ("b4_drone", (-24.5, 16.8, 3.33), (2281, 1555), 12),
)  # fmt: skip


def render(path, out, wanted, samples):
    views.clear_scene()
    views.load(path)
    land = views.ground()
    views.settings(samples)
    for name, view in VIEWS.items():
        if "all" in wanted or any(name.startswith(w) for w in wanted):
            land.hide_render = bool(view.get("silhouette"))  # the outline is judged alone
            views.still(out / f"{name}.png", view, NOON)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--install", action="store_true", help="also put the GLB and its manifest entry in scenery/KSTS")
    parser.add_argument("--views", default="")
    parser.add_argument("--samples", type=int, default=48)
    parser.add_argument("--no-build", action="store_true", help="measure, render and install the GLB already in --out")
    parser.add_argument("--draft", action="store_true", help="end well though a measure fails, so that a builder sends the files back")
    parser.add_argument("--break", dest="broken", choices=BREAKS, help="build it wrong on purpose, to see a gate fail")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    out = wanted.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    path = out / ENTRY["modelFile"]
    if not wanted.no_build:
        views.clear_scene()
        glb.export([build(wanted.broken)], path)
        glb.slim(path, NO_IMAGE)
    report = measure_hangar(path, out / "butler_hangar_measures.json")
    if wanted.views:
        render(path, out, wanted.views.split(","), wanted.samples)
    if wanted.install:
        if report.failed or wanted.broken:
            raise SystemExit("not installed: a measure failed, or it was built wrong on purpose")
        manifest.install(REPO / "scenery" / "KSTS", "KSTS", path, ENTRY, version=VERSION)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
