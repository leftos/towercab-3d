"""KOAK ground run-up enclosure: the open-ended pen south of the tower where jets run their engines against a blast deflector.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    blender --background --factory-startup --python-exit-code 1 --python scripts/scenery/koak/run_up_enclosure.py -- --out .tmp/scenery/koak

    --out DIR      where the GLB, run_up_enclosure_measures.json and any stills go
    --install      also copy the GLB into the mod folder and put its entry in manifest.json
    --views a,b    also render these stills, or "all"
    --draft        do not fail the run when a measure fails
    --no-build     measure and render the GLB already in --out

How it is put together: the wall is one closed shape round the whole U, with the level slots as flush dark cells of its
inner face and three dark lines as cells of its outer one. The two round caps, the low dark floor under the cap on the cab's
side and the level rails are sections carried along the inner face's line, and the deflector is one curved sheet with a
taller middle. Every leg of the outer frame is a closed bar of its own, bent where it turns upright. Places on and around a
wall are given by w, the distance outward from its inner face. The GLB is then read back from disk and measured.

Its images are drawn here too: a tile of wall panels that wraps both ways, whose upright joints fall on the legs, and a
sheet with the ribs of the cap and the corrugation of the deflector. The frame and the dark parts are plain colours.
Nothing gives light at night.

Axes: metres, Z up, the middle of the pen at ground level is the origin. +X (the dossier's u) points to compass bearing
310.1, out through the open end, and +Y (v) to 220.1, toward the marsh.

Sources in the comments: "brief" is docs/modelling/briefs/koak-tower-and-run-up-enclosure.md. L is lidar, D measured for
the brief, S an estimate settled in the brief, "chosen" a choice made here.
"""

import argparse
import math
import sys
from collections.abc import Callable
from itertools import pairwise
from pathlib import Path
from typing import NamedTuple

import numpy as np

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, measure, textures, views
from common.mesh import GROUND_ROWS, Solid, extrude, ground_shade, normalised, to_object

# ---------------------------------------------------------------- where it stands
AXIS = 310.1  # bearing of +X (dossier, L)
LATITUDE, LONGITUDE = 37.711656, -122.222198  # middle of the pen (dossier, L)
SKIRT = -5.0  # for the marsh side (brief)

# ---------------------------------------------------------------- walls: inner face, on the side of +v (L)
OPEN_U, SLOPE_U, BEND_U, BAY_U, BACK_U = 49.7, 30.3, -8.7, -28.7, -44.8
STRAIGHT_V, BAY_V = 40.7, 35.1
WALL_TOP, WALL_THICK = 12.3, 0.25  # L, S
WALL_END_U = OPEN_U - 0.03  # just short of the cap's end, or the two faces would lie in one plane (chosen)
# Dark cells of the inner face, flush: the app would draw a recess's level faces through the thin wall as dashes (brief).
SLOTS, SLOT_FROM_U = ((4.2, 5.0), (6.6, 7.5), (9.1, 9.9), (10.7, 11.7)), BEND_U + 0.2  # D, chosen
LEAN_HIGH, LEAN_OUT = 0.30, 0.10  # the upper part of each sheet between slots leans out by so much, in its shading only (brief)
LINES, LINES_FROM_U = ((4.86, 4.98), (7.36, 7.48), (9.12, 9.24)), 3.0  # dark lines on the outer face of the straight walls (D)

# ---------------------------------------------------------------- the round cap
CAP_OUT, CAP_RADIUS, CAP_TOP, CAP_OPEN_TOP = 1.4, 1.38, 13.7, 5.1  # distance of its middle from the inner face (brief)
CAP_SINK, CAP_SEGMENTS = 0.05, 16  # its inner edge goes on so far down in the wall (chosen); chosen, at least 12 (brief)
# Its underside slants: heights over the wall's top of the outer lip, and w and height of its lowest line, inside the wall (L).
CAP_LIP, CAP_FOOT_W, CAP_FOOT = 0.30, 0.20, -0.20
CAP_END_U = -28.5  # where its middle line ends, cut square across (L)
CAP_RISE = CAP_TOP - WALL_TOP
CAP_LIP_W = CAP_OUT + CAP_RADIUS * math.sqrt(1 - (CAP_LIP / CAP_RISE) ** 2)  # 2.75
# The floor under the cap on the side of -v, where the satellite picture shows the real cap: from where to where along u, and
# its section, w and height of the top's two edges. The top falls outward, and goes on into the wall to FLOOR_IN (brief).
FLOOR_U, FLOOR_TOP, FLOOR_IN, FLOOR_FOOT = (49.6, -28.5), ((WALL_THICK, 0.60), (1.8, 0.30)), 0.15, -4.97

# ---------------------------------------------------------------- the deflector: its front, u and height (L)
DEFLECTOR = (
    (-33.8, 0.1), (-34.7, 0.8), (-35.7, 1.7), (-36.7, 3.0), (-37.7, 5.25), (-38.2, 6.65), (-39.2, 8.1), (-40.2, 9.15), (-41.2, 10.05), (-41.6, 10.5),
)  # fmt: skip
DEFLECTOR_V, MIDDLE_V, SIDE_TOP, SHEET, SHEET_ROWS = 33.1, 9.2, 5.65, 0.10, (12, 10)  # L, L, L, S, chosen: below and above SIDE_TOP

POSTS_U, POST, POST_EVERY = (-38.0, -41.4), 0.20, 3.68  # the second row behind the middle part only (S)

# ---------------------------------------------------------------- the outer frame: lines as w and height
SIDE_LINE = ((5.4, 0.0), (2.65, 5.15), (2.65, WALL_TOP))  # the middle of legs and uprights beside the side walls (D, L)
BACK_LINE = ((4.5, 0.0), (0.0, WALL_TOP))  # of the legs behind the back wall (D)
LEG_WIDE, LEG_DEEP, INSIDE = 0.15, 0.20, 0.002  # S, S; how far a bar goes on into the one it meets (brief)
STRAIGHT_LEGS, BAY_LEGS, BACK_LEGS = np.linspace(-8.6, 44.6, 30), -44.4 + 1.83 * np.arange(9), np.linspace(-34.8, 34.8, 39)  # u, u, v (D)
ANGLED_LEGS = 1.61 + 1.83 * np.arange(11)  # distance from the bend along the wall (L)
SIDE_RAILS, BACK_RAILS = (1.93, 3.53, 5.17, 7.58, 10.0), (2.7, 5.1, 7.55, 10.0)  # D
RAIL_HIGH, RAIL_DEEP, RAIL_PAST = 0.15, 0.10, 0.11  # S, S; how far it runs on past the last leg (chosen)
# Cross braces: the number of the middle leg, counted from the lowest u or v, or along the wall from the bend.
BRACED_STRAIGHT, BRACED_ANGLED, BRACED_BAY, BRACED_BACK = (1, 14, 26), (1, 9), (1, 7), (1, 19, 37)  # L
BRACE = 0.10  # D
# From the legs' face, one for each of the two bars that meet, and how much farther the second one runs on (chosen).
BRACE_DEPTHS, BRACE_PAST = ((-0.03, 0.07), (-0.055, 0.045)), 0.025
# Under the cap the bars lie between the uprights instead, or they would stand 7 cm out past its lip (chosen).
TOP_BRACE_DEPTHS = ((-0.125, -0.025), (-0.15, -0.05))
BAY_RAIL, BAY_RAIL_WIDE, CROSS_BAR, CROSS_BAR_WIDE = (12.15, WALL_TOP), 0.15, (12.125, 12.275), 0.10  # heights D, widths chosen
SHEET_U, SHEET_LINE, SHEET_THICK = (0.5, 41.0), ((3.6, 1.55), (2.4, 2.85)), 0.06  # D

# Level faces hidden within 0.6 m behind an outer face that stay (chosen): material, and between which heights.
LEVELS_LEFT = (
    ("zinc_frame", 0, CAP_TOP),  # the ends of bars inside the bars they meet, in the same paint
    ("zinc_panel", WALL_TOP - 0.01, WALL_TOP + 0.01),  # the wall's top inside the cap
)

# ---------------------------------------------------------------- lamp arms on the inner faces: u of the lamps, and height (D)
ARMS = ((12.0, (24.4, 18.8, 11.5, 4.3, -3.0, -10.0, -17.2, -24.1, -31.5)), (3.9, (20.7, 6.0)))
ARM_REACH, ARM_THICK, LAMP_BOX = 0.8, 0.10, (0.50, 0.35, 0.15)  # brief; along the wall, out from it, high

# ---------------------------------------------------------------- colours (brief, "Enclosure materials"), roughness, reflection
PAINTS = {
    "panel": ("zinc_panel", "#A3A7AA", 0.75, 1),
    "cap": ("zinc_cap", "#C3C5C6", 0.85, 1),
    "frame": ("zinc_frame", "#8E9396", 0.80, 1),
    "dark": ("dark_gap", "#3A3C3E", 0.90, 1),
}
PANEL, CAP = PAINTS["panel"][1], PAINTS["cap"][1]
JOINT, JOINT_WIDE, JOINT_DEEP = 0.92, 0.03, 0.004  # of the panel's colour, metres (look guide, section 6), chosen
# Tones of the wall's inner panels, as parts of the tile's colour: 2 L* from the darkest to the lightest (brief).
TONES = (0.93, 1.0)
MIDDLE_TONE = sum(TONES) / 2
TONE_FROM, TONE_CUTS, TONE_ROUND = 2.5, (0, 2, 5, 9), 11  # a joint's height; panels where the tone changes, in each round (chosen)
TONE_LEGS = (24, 27)  # the same on the part of the straight walls that falls to the open end (chosen)

# ---------------------------------------------------------------- images: pixels, metres
TILE, TILE_HIGH = 512, 5.0  # two panels wide and two high (brief)
SHEET_WIDE, SHEET_TALL, SHEET_PANELS = 1024, 512, 4  # one picture width is four panels
STRIPS = {"ribs": (8, 264), "waves": (280, 424), "cap": (440, 464), "panel": (480, 504)}  # rows, from the bottom up
RIB_WIDE, RIB_HIGH = 0.05, 0.010  # chosen
WAVE, WAVES, WAVE_HIGH = 0.15, 6, 0.007  # the corrugation's step (S), how many the strip holds, and half its height (chosen)
TILE_SPOT = (0.25, 0.25)  # the middle of a panel, for faces that need no joint
SPOTS = {name: (0.5, sum(rows) / 2 / SHEET_TALL) for name, rows in STRIPS.items()}
rng = np.random.default_rng(576)


# ================================================================ a section carried along a line
def upright(x, y, z=0.0):
    return np.array([x, y, z])


def carry(name, path, sections, material, *, rounded=None, uv=None):
    """A closed shape: a section carried along a line seen from above, mitred at its bends and cut square at its ends.

    path holds x and y. sections holds one loop for each of its points: distance to the left of the line, and height,
    anticlockwise as seen by someone looking back along the line. material is one name, or one for each edge of the loop.
    rounded gives the smooth outward direction, left and up, of each loop point, or None where the edges are sharp.
    uv(left, m, p) is the place in the texture of point p, the loop's number m, beside a stretch whose left is given.
    """
    solid, path = Solid(name), [np.asarray(p, float) for p in path]
    ways = [normalised(b - a) for a, b in pairwise(path)]
    lefts = [np.array([-w[1], w[0]]) for w in ways]
    rings = []
    for k, (p, loop) in enumerate(zip(path, sections, strict=True)):
        before, after = lefts[max(k - 1, 0)], lefts[min(k, len(lefts) - 1)]
        left = (before + after) / (1 + before @ after)
        rings.append([upright(*(p + s * left), z) for s, z in loop])
    count = len(sections[0])
    materials = [material] * count if isinstance(material, str) else material

    def smooth(k, i, j):
        if not (rounded and rounded[i] and rounded[j]):
            return None
        turned = []
        for m in (i, j):
            climb = (sections[k + 1][m][1] - sections[k][m][1]) / np.linalg.norm(path[k + 1] - path[k])
            side, up = rounded[m]
            turned.append(normalised(upright(*(side * lefts[k] - climb * up * ways[k]), up)))
        return [turned[0], turned[1], turned[1], turned[0]]

    for k, (one, two) in enumerate(pairwise(rings)):
        for i in range(count):
            j = (i + 1) % count
            corner = [one[i], one[j], two[j], two[i]]
            spread = [uv(lefts[k], m, p) for m, p in zip((i, j, j, i), corner)] if uv else None
            solid.face(corner, materials[i], spread, smooth(k, i, j), [ground_shade(p[2]) for p in corner])
    close(solid, rings[0][::-1], materials[0])
    close(solid, rings[-1], materials[0])
    return solid


def close(solid, ring, material):
    """Fills an end between the two halves of its loop, so that the rows of a wall meet the rows of its sides."""
    n = len(ring)
    spot = {"cap": SPOTS["cap"], "panel": TILE_SPOT}.get(material, (0.5, 0.5))
    for i in range(n // 2 - 1 + n % 2):
        corner = [ring[i], ring[i + 1], ring[n - 2 - i], ring[n - 1 - i]]
        solid.face(corner, material, [spot] * 4, None, [ground_shade(p[2]) for p in corner])


def chain(name, rings, material):
    """A closed bar through loops of points, each face turned away from the middle of the loops it joins."""
    solid, rings = Solid(name), [[np.asarray(p, float) for p in ring] for ring in rings]

    def face(corner, body):
        solid.face(corner, material, None, None, [ground_shade(p[2]) for p in corner], sum(corner) / len(corner) - body)

    for one, two in pairwise(rings):
        body = (sum(one) + sum(two)) / (2 * len(one))
        for i in range(len(one)):
            j = (i + 1) % len(one)
            face([one[i], one[j], two[j], two[i]], body)
    face(rings[0], sum(rings[1]) / len(rings[1]))
    face(rings[-1], sum(rings[-2]) / len(rings[-2]))
    return solid


# ================================================================ places along the walls
class Place(NamedTuple):
    """A point on a wall's inner face, seen from above, with the directions outward and along the wall."""

    foot: np.ndarray
    out: np.ndarray
    along: np.ndarray

    def at(self, w, s, z):
        """The point w outward and s along the wall from here, at height z."""
        return upright(*(self.foot + w * self.out + s * self.along), z)


def straight_place(u, side, v=STRAIGHT_V):
    return Place(np.array([u, side * v]), np.array([0.0, side]), np.array([1.0, 0.0]))


def angled_place(s, side):
    """The place s from the bend along the angled wall."""
    bend = np.array([BEND_U, STRAIGHT_V])
    along = normalised(np.array([BAY_U, BAY_V]) - bend)
    turned = np.array([1.0, side])
    return Place((bend + s * along) * turned, np.array([along[1], -along[0]]) * turned, along * turned)


def back_place(v):
    return Place(np.array([BACK_U, v]), np.array([-1.0, 0.0]), np.array([0.0, 1.0]))


class Panels(NamedTuple):
    """The row of panels on one wall, one from leg to leg: which wall, the foot of its first leg, the way and the step."""

    wall: int
    start: np.ndarray
    along: np.ndarray
    step: float

    def number(self, p):
        """How many panels a point lies from the first leg."""
        return float((np.asarray(p[:2]) - self.start) @ self.along / self.step)


def panels_at(p, facing):
    """The panels of the wall beside a point, on a face that looks inward or outward."""
    side = 1 if p[1] > 0 else -1
    if abs(facing[0]) > 0.9:
        kind, places = 0, [back_place(v) for v in BACK_LEGS[:2]]
    elif abs(facing[0]) > 0.1:
        kind, places = 1 + (side > 0), [angled_place(s, side) for s in ANGLED_LEGS[:2]]
    elif p[0] > (BEND_U + BAY_U) / 2:
        kind, places = 3 + (side > 0), [straight_place(u, side) for u in STRAIGHT_LEGS[:2]]
    else:
        kind, places = 5 + (side > 0), [straight_place(u, side, BAY_V) for u in BAY_LEGS[:2]]
    return Panels(kind, places[0].foot, places[0].along, float(np.linalg.norm(places[1].foot - places[0].foot)))


def spring(u):
    """Height of the wall's top, where the cap springs from it: level, then falling straight to the open end."""
    return WALL_TOP - (CAP_TOP - CAP_OPEN_TOP) * max(0.0, (u - SLOPE_U) / (OPEN_U - SLOPE_U))


CAP_SLANT = (CAP_LIP - CAP_FOOT) / (CAP_LIP_W - CAP_FOOT_W)


def underside(u, w):
    """Height of the cap's dark underside."""
    return spring(u) + CAP_FOOT + (w - CAP_FOOT_W) * CAP_SLANT


def fallen_to(z):
    """The u at which the wall's falling top has come down to a height."""
    return SLOPE_U + (WALL_TOP - z) * (OPEN_U - SLOPE_U) / (CAP_TOP - CAP_OPEN_TOP)


# ================================================================ walls and caps
def wall_columns():
    """The upright lines that cut the U into lengths, from one open end to the other: place seen from above, the step outward
    for one metre of w, and the height of the wall's top. Then how many lengths from each open end have slots, and dark lines."""
    levels = [z for pair in (*SLOTS, *LINES) for z in pair]
    places = (WALL_END_U, SLOPE_U, LINES_FROM_U, SLOT_FROM_U, *(STRAIGHT_LEGS[k] for k in TONE_LEGS), *(fallen_to(z) for z in levels))
    straight = sorted(places, reverse=True)
    half = [(u, STRAIGHT_V) for u in straight] + [(BEND_U, STRAIGHT_V), (BAY_U, BAY_V), (BACK_U, BAY_V)]
    path = [np.array(p) for p in half + [(u, -v) for u, v in half[::-1]]]
    outs = [np.array([w[1], -w[0]]) for w in (normalised(b - a) for a, b in pairwise(path))]
    steps = [(a + b) / (1 + a @ b) for a, b in zip([outs[0], *outs], [*outs, outs[-1]])]
    return [(p, step, spring(p[0])) for p, step in zip(path, steps)], straight.index(SLOT_FROM_U), straight.index(LINES_FROM_U)


class Look(NamedTuple):
    """How a stretch of wall is drawn: the way it faces, a point's place on the tile, its tone, and a leaning normal."""

    facing: np.ndarray
    uv: Callable = lambda p: TILE_SPOT
    tone: float = MIDDLE_TONE
    normal: np.ndarray | None = None


def tone_of(wall, panel, z):
    """The tone of the group of panels round a place: a few panels wide, and one sheet or one or two courses high."""
    group = TONE_ROUND * (panel // TONE_ROUND) + sum(panel % TONE_ROUND >= cut for cut in TONE_CUTS)
    course = sum(z > level - 1e-6 for level in (5.0, 7.5, 9.9, 11.7))
    return np.random.default_rng((wall, int(group) + 50, course)).uniform(*TONES)


class Walls:
    """The whole U as one closed shape.

    Upright lines cut it into lengths, and each length has rows of its own on its inner and its outer face. The falling top
    passes through corners of these cells, so that each is whole, cut from corner to corner, or gone. Where the tone of the
    inner panels changes there are further cuts, only from the joint at TONE_FROM upward.
    """

    def __init__(self):
        self.solid = Solid("walls")
        self.columns, self.slotted, self.lined = wall_columns()
        self.last = len(self.columns) - 1
        for i in range(self.last):
            self.inner_face(i)
            self.outer_face(i)
            self.patch(self.across(i, 0, SKIRT), self.across(i, WALL_THICK, SKIRT), "panel", Look((0, 0, -1)))
        self.ends()

    def beside_opening(self, i, count):
        return i < count or i >= self.last - count

    def top(self, i):
        """The highest point of a length's top."""
        return max(self.columns[i][2], self.columns[i + 1][2])

    def inner_rows(self, i):
        foot = [SKIRT, *GROUND_ROWS, TONE_FROM]
        if not self.beside_opening(i, self.slotted):
            return [*foot, 5.0, 7.5, WALL_TOP]
        whole = min(self.columns[i][2], self.columns[i + 1][2]) + 1e-6
        lean = [z - LEAN_HIGH for z in (*(low for low, _ in SLOTS), WALL_TOP) if z <= whole]
        return sorted([*foot, *lean, *(z for slot in SLOTS for z in slot), WALL_TOP])

    def outer_rows(self, i):
        lines = [z for line in LINES for z in line] if self.beside_opening(i, self.lined) else []
        return [SKIRT, *GROUND_ROWS, *lines, WALL_TOP]

    def at(self, c, w, z):
        place, step, top = self.columns[c]
        return upright(*(place + w * step), min(z, top))

    def across(self, i, w, z):
        """The level line over one length."""
        return [self.at(i, w, z), self.at(i + 1, w, z)]

    def up(self, c, w, rows, low, high):
        """The upright line at a column from one height to another, with the corners of the lengths on both sides of it."""
        heights = {round(min(z, self.columns[c][2]), 6) for i in (c - 1, c) if 0 <= i < self.last for z in rows(i)}
        return [self.at(c, w, z) for z in sorted(heights) if low - 1e-5 <= z <= high + 1e-5]

    def patch(self, left, right, material, look):
        """Fills the space between two lines of points."""
        shade = lambda p: ground_shade(p[2]) * (look.tone if material == "panel" else 1.0)
        if len(left) == len(right) == 2:
            corner = [left[0], right[0], right[1], left[1]]
            normals = None if look.normal is None else [look.normal] * 4
            self.solid.face(corner, material, [look.uv(p) for p in corner], normals, [shade(p) for p in corner], look.facing)
        else:
            self.solid.strip(left, right, material, look.facing, look.uv, look.normal, shade)

    def outward(self, i):
        way = normalised(self.columns[i + 1][0] - self.columns[i][0])
        return np.array([way[1], -way[0], 0.0])

    def tile(self, i):
        """The panels of a length, and where a point of it lies on the tile."""
        panels = panels_at((self.columns[i][0] + self.columns[i + 1][0]) / 2, self.outward(i))
        return panels, lambda p: (panels.number(p) / 2, p[2] / TILE_HIGH)

    def outer_face(self, i):
        look, rows = Look(self.outward(i), self.tile(i)[1]), self.outer_rows(i)
        for low, high in pairwise(rows):
            if low < self.top(i) - 1e-6:
                sides = [self.up(c, WALL_THICK, self.outer_rows, low, high) for c in (i, i + 1)]
                self.patch(*sides, "dark" if any(low == foot for foot, _ in LINES) else "panel", look)

    def tone_cuts(self, i, panels):
        """Places on the inner face of a level length where the tone changes."""
        (a, _, top), (b, _, other) = self.columns[i], self.columns[i + 1]
        first, last = panels.number(a), panels.number(b)
        if top != other:
            return []
        numbers = range(math.ceil(min(first, last) + 0.2), math.floor(max(first, last) - 0.2) + 1)
        chosen = [n for n in numbers if n % TONE_ROUND in TONE_CUTS]
        return [a + (b - a) * (n - first) / (last - first) for n in (chosen if first < last else chosen[::-1])]

    def inner_face(self, i):
        out, (panels, uv) = self.outward(i), self.tile(i)
        cuts, rows = self.tone_cuts(i, panels), self.inner_rows(i)
        slotted, top = self.beside_opening(i, self.slotted), self.top(i)
        lean = normalised(LEAN_OUT * np.array([0, 0, 1.0]) - LEAN_HIGH * out)
        front = lambda z: [self.at(i, 0, z), *(upright(*p, z) for p in cuts), self.at(i + 1, 0, z)]
        for r, (low, high) in enumerate(pairwise(rows)):
            if low >= top - 1e-6:
                break
            if slotted and any(low == foot for foot, _ in SLOTS):
                self.patch(front(low), front(high), "dark", Look(-out))
            elif high <= TONE_FROM:
                # The row under the changing tones joins the few lines below to the many above.
                self.patch(self.across(i, 0, low), front(high) if high == TONE_FROM else self.across(i, 0, high), "panel", Look(-out, uv))
            else:
                leaning = slotted and any(abs(low + LEAN_HIGH - z) < 1e-6 for z in rows[r + 1 : r + 2]) and low != TONE_FROM
                self.sheets(i, cuts, (low, high), Look(-out, uv, normal=lean if leaning else None))
            if high >= top - 1e-6:
                self.patch(front(high), self.across(i, WALL_THICK, high), "panel", Look((0, 0, 1)))

    def sheets(self, i, cuts, heights, look):
        """One row of the inner face, cut where its tone changes."""
        panels, _ = self.tile(i)
        lines = [self.up(i, 0, self.inner_rows, *heights)]
        lines += [[upright(*p, z) for z in heights] for p in cuts]
        lines.append(self.up(i + 1, 0, self.inner_rows, *heights))
        for left, right in pairwise(lines):
            middle = (panels.number(left[0]) + panels.number(right[0])) / 2
            self.patch(left, right, "panel", look._replace(tone=tone_of(panels.wall, middle, heights[0])))

    def ends(self):
        """The wall's two open ends."""
        look = Look((1, 0, 0))
        for c in (0, self.last):
            for low, high in pairwise([SKIRT, *GROUND_ROWS, self.columns[c][2]]):
                sides = self.up(c, 0, self.inner_rows, low, high), self.up(c, WALL_THICK, self.outer_rows, low, high)
                self.patch(*sides, "panel", look)


def angled_end(u, w):
    """The point of the angled wall's inner line on the side of +v that has u at a distance w outward from it."""
    bend, bay = np.array([BEND_U, STRAIGHT_V]), np.array([BAY_U, BAY_V])
    along = normalised(bay - bend)
    out = np.array([along[1], -along[0]])
    reach = (u - bend[0] - w * out[0]) / along[0]
    return tuple(bend + reach * along)


def cap_path():
    """The inner face's line under the cap on the side of +v, from the open end to where the cap stops."""
    return [(OPEN_U, STRAIGHT_V), (SLOPE_U, STRAIGHT_V), (BEND_U, STRAIGHT_V), angled_end(CAP_END_U, CAP_OUT)]


def build_floor():
    """The dark floor under the cap beside the wall on the side of -v, whose front runs down as the skirt."""
    (near, head), (far, foot) = FLOOR_TOP
    inner = head + (near - FLOOR_IN) * (head - foot) / (far - near)
    rows = (FLOOR_FOOT, *(row for row in GROUND_ROWS if row < foot))
    section = [*((-FLOOR_IN, z) for z in (*rows, inner)), *((-far, z) for z in (foot, *rows[::-1]))]
    path = [(FLOOR_U[0], STRAIGHT_V), (BEND_U, STRAIGHT_V), angled_end(FLOOR_U[1], (near + far) / 2)]
    return carried("floor under the cap", [(u, -v) for u, v in path[::-1]], section, "dark")


def build_caps():
    turns = np.linspace(0, math.pi - math.asin(CAP_LIP / CAP_RISE), CAP_SEGMENTS + 1)
    arc = [(CAP_RADIUS * math.cos(t), CAP_RISE * math.sin(t)) for t in turns]
    facing = [normalised([math.cos(t) / CAP_RADIUS, math.sin(t) / CAP_RISE]) for t in turns]
    section = lambda z: [(-CAP_OUT + CAP_RADIUS, z - CAP_SINK), *((-CAP_OUT + s, z + h) for s, h in arc), (-CAP_FOOT_W, z + CAP_FOOT)]
    path = cap_path()
    rounded = [None, *(tuple(f) for f in facing), None]
    # From the outer lip on, the loop's last two edges are the underside and its step up inside the wall.
    materials = ["cap"] * len(arc) + ["dark"] * 2
    low, high = (row / SHEET_TALL for row in STRIPS["ribs"])

    def uv(left, m, p):
        across = min(max(m - 1, 0), CAP_SEGMENTS) / CAP_SEGMENTS
        return panels_at(p, left).number(p) / SHEET_PANELS, low + 0.02 + (high - low - 0.04) * across

    other = [(u, -v) for u, v in path[::-1]]
    return [carry("cap", line, [section(spring(u)) for u, _ in line], materials, rounded=rounded, uv=uv) for line in (path, other)]


def sheet_profile():
    """Points up the deflector's front, bottom first, on a smooth curve (cubic spline) through the table: their distance along
    it, places and outward directions, and which of them lies at the height where the side parts end."""
    given = np.array(DEFLECTOR, float)
    place = np.append(0, np.cumsum(np.linalg.norm(np.diff(given, axis=0), axis=1)))
    gap, n = np.diff(place), len(given)
    a, b = np.eye(n), np.zeros((n, 2))
    for i in range(1, n - 1):
        a[i, i - 1 : i + 2] = gap[i - 1], 2 * (gap[i - 1] + gap[i]), gap[i]
        b[i] = 6 * ((given[i + 1] - given[i]) / gap[i] - (given[i] - given[i - 1]) / gap[i - 1])
    bend = np.linalg.solve(a, b)

    def at(s):
        i = min(int(np.searchsorted(place, s, "right")) - 1, n - 2)
        p, q = (place[i + 1] - s) / gap[i], (s - place[i]) / gap[i]
        return p * given[i] + q * given[i + 1] + ((p**3 - p) * bend[i] + (q**3 - q) * bend[i + 1]) * gap[i] ** 2 / 6

    fine = np.linspace(0, place[-1], 4000)
    heights = np.array([at(s)[1] for s in fine])
    ledge, *ground = (fine[np.abs(heights - z).argmin()] for z in (SIDE_TOP, *GROUND_ROWS[1:]))
    below, above = SHEET_ROWS
    steps = sorted({*np.linspace(0, ledge, below + 1), *np.linspace(ledge, place[-1], above + 1), *ground})
    points, normals = [], []
    for s in steps:
        e = 1e-3
        way = normalised(at(min(s + e, place[-1])) - at(max(s - e, 0)))
        points.append(at(s))
        normals.append(np.array([way[1], -way[0]]))
    return steps, points, normals, steps.index(ledge)


def wave_uvs(start, end, v0, v1):
    """The place in the sheet of a row of the deflector between two distances up its front and two v, for its four corners.

    A row begins on the strip's first wave, wherever it lies. The strip's upright joints fall on the posts.
    """
    low, high = STRIPS["waves"]
    first = start / WAVE % 1
    foot, head = ((low + n / WAVES * (high - low)) / SHEET_TALL for n in (first, first + (end - start) / WAVE))
    return [(v / (2 * POST_EVERY), h) for v, h in ((v0, foot), (v1, foot), (v1, head), (v0, head))]


def build_deflector():
    """One curved sheet over the whole width, whose middle part goes on up above the sides."""
    steps, points, normals, ledge = sheet_profile()
    solid, foot = Solid("deflector"), points[0][0]
    # Below its foot the sheet runs straight down, for ground that lies lower.
    down = [(np.array([foot, z]), np.array([foot - SHEET, z])) for z in (SKIRT, 0.0)]
    rows = down + [(p, p - SHEET * n) for p, n in zip(points, normals)]
    bent = [None] * len(down) + normals
    ledge, last = ledge + len(down), len(rows) - 1

    def face(corner, facing, turned=None, uvs=None):
        solid.face(corner, "cap", uvs or [SPOTS["panel"]] * 4, turned, [ground_shade(p[2]) for p in corner], facing)

    def spots(k, side, v0, v1):
        x, z = rows[k][side]
        return [np.array([x, v0, z]), np.array([x, v1, z])]

    for v0, v1, top in ((-DEFLECTOR_V, -MIDDLE_V, ledge), (-MIDDLE_V, MIDDLE_V, last), (MIDDLE_V, DEFLECTOR_V, ledge)):
        for k in range(top):
            for side, way in ((0, 1), (1, -1)):
                corner = spots(k, side, v0, v1) + spots(k + 1, side, v0, v1)[::-1]
                smooth = [upright(way * n[0], 0, way * n[1]) for n in (bent[k], bent[k], bent[k + 1], bent[k + 1])] if k >= len(down) else None
                face(corner, (way, 0, 0), smooth, wave_uvs(*steps[k - len(down) :][:2], v0, v1) if k >= len(down) else None)
        face(spots(top, 0, v0, v1) + spots(top, 1, v0, v1)[::-1], (0, 0, 1))
        face(spots(0, 0, v0, v1) + spots(0, 1, v0, v1)[::-1], (0, 0, -1))
    for way in (-1, 1):
        for v, low, high in ((DEFLECTOR_V, 0, ledge), (MIDDLE_V, ledge, last)):
            for k in range(low, high):
                ends = [upright(rows[m][side][0], way * v, rows[m][side][1]) for m, side in ((k, 0), (k + 1, 0), (k + 1, 1), (k, 1))]
                face(ends, (0, way, 0))
    return solid


def sheet_middle():
    """The height of the middle of the deflector's sheet over a place u, for what ends inside it."""
    _, points, normals, _ = sheet_profile()
    middle = np.array([p - SHEET / 2 * n for p, n in zip(points, normals)])[::-1]
    return lambda u: float(np.interp(u, middle[:, 0], middle[:, 1]))


def build_posts():
    """The posts behind the deflector, each cut on the slant inside the sheet it carries."""
    middle, half = sheet_middle(), POST / 2
    outermost = DEFLECTOR_V - half - 0.03  # the last one stays inside the sheet's end
    count = int(DEFLECTOR_V / POST_EVERY + 0.01)
    made = []
    for v in np.clip(POST_EVERY * np.arange(-count, count + 1), -outermost, outermost):
        inner = abs(v) < MIDDLE_V
        for u in POSTS_U if inner else POSTS_U[:1]:
            outline = [(u - half, v - half), (u + half, v - half), (u + half, v + half), (u - half, v + half)]
            top = lambda x, y, inner=inner: middle(x) if inner else min(middle(x), SIDE_TOP - SHEET)
            made.append(extrude("deflector post", outline, SKIRT, top, "frame"))
    return made


# ================================================================ the outer frame
def skin(line, z):
    """The outer face of the legs at a height: the point there, as w and height, and the direction it faces."""
    (w0, z0), (w1, z1) = next((a, b) for a, b in pairwise(line) if z <= b[1] or b == line[-1])
    way = normalised((w1 - w0, z1 - z0))
    facing = np.array([way[1], -way[0]])
    return np.array([w0 + (w1 - w0) * (z - z0) / (z1 - z0) + LEG_DEEP / 2 / facing[0], z]), facing


def leg(place, line, cut):
    """One leg, from the skirt to the last point of its line, bent at the points between.

    cut is the direction across the plane its upper end is cut in: outward, along the wall and up.
    """
    (w0, z0), (w1, z1) = line[:2]
    foot = [(w0 + (w1 - w0) * (z - z0) / (z1 - z0), z) for z in GROUND_ROWS[2:]]  # rows for the darkening at the ground
    points = [np.array(p) for p in ((w0, SKIRT), (w0, z0), *foot, *line[1:])]
    ways = [normalised(b - a) for a, b in pairwise(points)]
    faces = [np.array([w[1], -w[0]]) for w in ways]
    steps = [faces[0], *((a + b) / (1 + a @ b) for a, b in pairwise(faces)), faces[-1]]
    corners = [(way * LEG_DEEP / 2, side * LEG_WIDE / 2) for way, side in ((-1, -1), (-1, 1), (1, 1), (1, -1))]
    rings = [[(*(p + d * step), s) for d, s in corners] for p, step in zip(points, steps)]
    level = np.array([cut[0], cut[2]])
    rings[-1] = [(*(np.array([w, z]) - ways[-1] * (level @ ((w, z) - points[-1]) + cut[1] * s) / (level @ ways[-1])), s) for w, z, s in rings[-1]]
    return chain("leg", [[place.at(w, s, z) for w, z, s in ring] for ring in rings], "frame")


def side_places(side):
    """The places of all legs beside one side wall: straight wall, angled wall and rear bay."""
    return (
        [straight_place(u, side) for u in STRAIGHT_LEGS],
        [angled_place(s, side) for s in ANGLED_LEGS],
        [straight_place(u, side, BAY_V) for u in BAY_LEGS],
    )


def build_legs():
    made, w = [], SIDE_LINE[1][0]
    for side in (1, -1):
        straight, angled, bay = side_places(side)
        for place in straight + angled:
            # Under the cap an upright ends just inside it, cut as its underside slants and falls.
            u = place.foot[0]
            fall = (spring(u + 0.1) - spring(u - 0.1)) / 0.2 * place.along[0]
            made.append(leg(place, (*SIDE_LINE[:2], (w, underside(u, w) + INSIDE)), (-CAP_SLANT, -fall, 1.0)))
        # In a rear bay it ends inside the rail on top.
        made += [leg(place, (*SIDE_LINE[:2], (w, BAY_RAIL[0] + INSIDE)), (0.0, 0.0, 1.0)) for place in bay]
    (w0, z0), (w1, z1) = BACK_LINE
    end = WALL_THICK - INSIDE
    line = ((w0, z0), (end, z0 + (z1 - z0) * (end - w0) / (w1 - w0)))
    return made + [leg(back_place(v), line, (1.0, 0.0, 0.0)) for v in BACK_LEGS]


def rail_section(line, z):
    """A rail's section against the legs' face at a height: distance to the left of the wall's line, and height."""
    middle, out = skin(line, z)
    up = np.array([-out[1], out[0]]) * RAIL_HIGH / 2
    near, far = middle - INSIDE * out, middle + (RAIL_DEEP - INSIDE) * out
    return [(-w, h) for w, h in (near - up, near + up, far + up, far - up)]


def along_side(side, first, last):
    """The line of a side wall's inner face between two places u, for carrying a section with its outside on the right."""
    bends = [(BEND_U, STRAIGHT_V), (BAY_U, BAY_V)]
    across = lambda u: STRAIGHT_V if u > BEND_U else BAY_V
    path = [(first, across(first)), *(p for p in bends if last < p[0] < first), (last, across(last))]
    return path if side > 0 else [(u, -v) for u, v in path[::-1]]


def carried(name, path, section, material):
    return carry(name, path, [section] * len(path), material)


def rail_end(z):
    """The u at which a side rail ends, toward the open end: just past the last leg it reaches under the cap's falling lip."""
    under_lip = fallen_to(z + RAIL_HIGH / 2 - CAP_LIP)
    return max(u for u in STRAIGHT_LEGS + RAIL_PAST if u < under_lip)


def build_rails():
    made = []
    bay_end = BAY_LEGS[0] - RAIL_PAST
    for side in (1, -1):
        for z in SIDE_RAILS:
            path = along_side(side, rail_end(z), bay_end)
            made.append(carried("rail", path, rail_section(SIDE_LINE, z), "frame"))
        # Over a rear bay: a rail on the uprights, which runs on into the cap's end, and a bar from it to the wall at each.
        near, far = (SIDE_LINE[1][0] + way * BAY_RAIL_WIDE / 2 for way in (-1, 1))
        low, high = BAY_RAIL
        section = [(-near, low), (-near, high), (-far, high), (-far, low)]
        made.append(carried("bay rail", along_side(side, BAY_U - 0.05, bay_end), section, "frame"))
        for place in side_places(side)[2]:
            made.append(block("cross bar", place, (WALL_THICK - INSIDE, near + INSIDE), CROSS_BAR_WIDE, CROSS_BAR, "frame"))
    reach = BACK_LEGS[-1] + RAIL_PAST
    return made + [carried("back rail", [(BACK_U, reach), (BACK_U, -reach)], rail_section(BACK_LINE, z), "frame") for z in BACK_RAILS]


def block(name, place, w, wide, heights, material):
    """An upright block on a wall, between two values of w and two heights."""
    half, (low, high) = wide / 2, heights
    outline = ((-half, low), (half, low), (half, high), (-half, high))
    return chain(name, [[place.at(x, s, z) for s, z in outline] for x in w], material)


def brace(place, line, spots, cuts, depths):
    """A slanting bar on the legs' face through two spots, each as distance along the wall and height, cut level at two heights."""
    (s0, z0), (s1, z1) = spots
    _, out = skin(line, sum(cuts) / 2)
    run, rise = s1 - s0, (z1 - z0) / out[0]
    half = BRACE / 2 * math.hypot(run, rise) / abs(rise)
    rings = []
    for z in cuts:
        s, middle = s0 + run * (z - z0) / (z1 - z0), skin(line, z)[0]
        (near, low), (far, high) = (middle + d * out for d in depths)
        rings.append([place.at(near, s - half, low), place.at(near, s + half, low), place.at(far, s + half, high), place.at(far, s - half, high)])
    return chain("brace", rings, "frame")


def braced(place, line, levels, top, gap):
    """The cross braces round one leg: in every tier two bars, which meet on that leg at its lower and upper rail in turn.

    levels are the heights between the tiers, top is the height a tier that goes up to the wall's top ends at, and gap the
    distance to the next leg.
    """
    made = []
    for k, (low, high) in enumerate(pairwise(levels)):
        # A bar ends just inside the rails; the lowest goes on into the ground and the highest into the wall.
        cuts = (low + RAIL_HIGH / 2 - INSIDE if k else -0.05, high - RAIL_HIGH / 2 + INSIDE if high < WALL_TOP else top)
        if cuts[1] > top:
            break
        for way, depths, on in zip((-1, 1), BRACE_DEPTHS, (0.0, BRACE_PAST)):
            ends = (way * gap, 0.0) if k % 2 == 0 else (0.0, way * gap)
            made.append(brace(place, line, tuple(zip(ends, (low, high))), (cuts[0] - on, cuts[1] + on), depths))
    return made


def braced_under_cap(place, gap):
    """The highest tier under the level cap: two bars from the middle leg at the top rail to the next legs at the cap.

    Both ends of a bar lie inside the legs it joins.
    """
    low, high = SIDE_RAILS[-1], underside(0, SIDE_LINE[1][0])
    cuts = (low + 0.015, high - 0.01)
    return [
        brace(place, SIDE_LINE, ((0.0, low), (way * gap, high)), (cuts[0] - on, cuts[1] + on), depths)
        for way, depths, on in zip((-1, 1), TOP_BRACE_DEPTHS, (0.0, BRACE_PAST))
    ]


def build_braces():
    made = []
    for side in (1, -1):
        straight, angled, bay = side_places(side)
        for places, chosen in ((straight, BRACED_STRAIGHT), (angled, BRACED_ANGLED)):
            gap = np.linalg.norm(places[1].foot - places[0].foot)
            for place in (places[k] for k in chosen):
                far = place.foot[0] + gap
                made += braced(place, SIDE_LINE, [0.0, *SIDE_RAILS], underside(far, CAP_LIP_W), gap)
                if far < SLOPE_U:
                    made += braced_under_cap(place, gap)
        for place in (bay[k] for k in BRACED_BAY):
            made += braced(place, SIDE_LINE, [0.0, *SIDE_RAILS, WALL_TOP], WALL_TOP - CAP_SINK + INSIDE, BAY_LEGS[1] - BAY_LEGS[0])
    gap = BACK_LEGS[1] - BACK_LEGS[0]
    for k in BRACED_BACK:
        made += braced(back_place(BACK_LEGS[k]), BACK_LINE, [0.0, *BACK_RAILS, WALL_TOP], WALL_TOP - 0.1, gap)
    return made


def build_sheets():
    """The sloping sheet behind the legs of each straight wall."""
    foot, head = (np.array(p) for p in SHEET_LINE)
    way = normalised(head - foot)
    half = np.array([way[1], -way[0]]) * SHEET_THICK / 2
    section = [(-w, z) for w, z in (foot - half, head - half, head + half, foot + half)]
    foot_v, head_v = 0.06, 0.06 + float(np.linalg.norm(head - foot)) / TILE_HIGH  # clear of the tile's level joints
    uv = lambda left, m, p: (panels_at(p, left).number(p) / 2, (foot_v, head_v, head_v, foot_v)[m])
    paths = [along_side(side, SHEET_U[1], SHEET_U[0]) for side in (1, -1)]
    return [carry("sloping sheet", path, [section] * len(path), "panel", uv=uv) for path in paths]


def build_arms():
    """The lamp arms on the inner faces, each a bar with a box at its end. The lidar's place is that of the box."""
    made, (wide, deep, high) = [], LAMP_BOX
    lamp_w = -ARM_REACH - deep / 2
    for side in (1, -1):
        for z, places in ARMS:
            for u in places:
                if BAY_U < u < BEND_U:
                    slanted = angled_place(0, side)
                    place = angled_place((u - slanted.at(lamp_w, 0, 0)[0]) / slanted.along[0], side)
                else:
                    place = straight_place(u, side, STRAIGHT_V if u > BEND_U else BAY_V)
                half = ARM_THICK / 2
                made.append(block("lamp arm", place, (INSIDE, -ARM_REACH - INSIDE), ARM_THICK, (z - half, z + half), "frame"))
                made.append(block("lamp box", place, (-ARM_REACH, -ARM_REACH - deep), wide, (z - high / 2, z + high / 2), "dark"))
    return made


# ================================================================ images and materials
def soft_noise(size, reach):
    """Even, soft mottling from -1 to 1 that wraps both ways."""
    waves = np.fft.fftfreq(size) * size
    fall = np.exp(-(waves[:, None] ** 2 + waves[None, :] ** 2) / (2 * (size / reach) ** 2))
    fall[:3, :3] = 0  # no patch as big as the tile, or the eye finds the repeat
    made = np.fft.ifft2(np.fft.fft2(rng.standard_normal((size, size))) * fall).real
    return np.clip(made / (2.5 * made.std()), -1, 1)


def joints(size, metres, count):
    """How much of a joint covers each pixel along one side of an image, with so many joints evenly spaced from its edge."""
    half = JOINT_WIDE / 2 * size / metres
    return np.max([textures.line(size, size * k / count, half - 1, 2) for k in range(count)], axis=0)


def draw_tile():
    """Two panels by two, with soft joints: colour and relief."""
    wide = 2 * (STRAIGHT_LEGS[1] - STRAIGHT_LEGS[0])
    joint = np.maximum(joints(TILE, wide, 2)[None, :], joints(TILE, TILE_HIGH, 2)[:, None])
    face = textures.to_linear(textures.rgb(PANEL)) / MIDDLE_TONE
    colour = textures.to_srgb(face * (1 + 0.012 * soft_noise(TILE, 60)[:, :, None]))
    return textures.blend(colour, textures.to_srgb(face) * JOINT, joint), textures.normal_map(-JOINT_DEEP * joint, wide, TILE_HIGH)


def draw_sheet():
    """The strips of the cap and the deflector: colour and relief."""
    colour, bump = textures.blank(SHEET_WIDE, SHEET_TALL, textures.rgb(CAP)), textures.blank(SHEET_WIDE, SHEET_TALL, (0.5, 0.5, 1.0))
    wide = SHEET_PANELS * (STRAIGHT_LEGS[1] - STRAIGHT_LEGS[0])
    edges = {name: (low - 8, high + 8) for name, (low, high) in STRIPS.items()}  # each strip fills half the gap beside it

    low, high = edges["ribs"]
    half = RIB_WIDE / 2 * SHEET_WIDE / wide
    rib = np.max([textures.line(SHEET_WIDE, SHEET_WIDE * k / SHEET_PANELS, half - 2, 4) for k in range(SHEET_PANELS)], axis=0)
    rib = rib[None, :] * np.ones((high - low, 1))
    colour[low:high] = textures.blend(colour[low:high], textures.rgb(CAP) * JOINT, rib)
    bump[low:high] = textures.normal_map(RIB_HIGH * rib, wide, wide * (high - low) / SHEET_WIDE)

    low, high = edges["waves"]
    step = (STRIPS["waves"][1] - STRIPS["waves"][0]) / WAVES
    phase = (np.arange(low, high) + 0.5 - STRIPS["waves"][0]) / step
    joint = joints(SHEET_WIDE, 2 * POST_EVERY, 2)[None, :] * np.ones((high - low, 1))
    colour[low:high] = textures.blend(textures.blank(SHEET_WIDE, high - low, textures.rgb(PANEL)), textures.rgb(PANEL) * JOINT, joint)
    relief = WAVE_HIGH * np.cos(2 * np.pi * phase)[:, None] - JOINT_DEEP * joint
    bump[low:high] = textures.normal_map(relief, 2 * POST_EVERY, WAVE * (high - low) / step, wrap=False)

    low, high = edges["panel"]
    colour[low:high] = textures.rgb(PANEL)
    return colour, bump


def make_materials():
    images = {}
    for key, name, (colour, bump) in (("panel", "panel_tile", draw_tile()), ("cap", "cap_sheet", draw_sheet())):
        images[key] = {"base": textures.image(f"{name}_colour", colour), "normal": textures.image(f"{name}_normal", bump, data=True)}
    return {
        key: textures.material(name, colour, rough, reflection=shine, **images.get(key, {})) for key, (name, colour, rough, shine) in PAINTS.items()
    }


def build():
    solids = [Walls().solid, *build_caps(), build_floor(), build_deflector(), *build_posts()]
    solids += [*build_legs(), *build_rails(), *build_braces(), *build_sheets(), *build_arms()]
    counts = {}
    for solid in solids:
        counts[solid.name] = counts.get(solid.name, 0) + len(solid.triangles)
    print("PARTS, triangles", counts)
    return to_object("koak run-up enclosure", solids, make_materials())


# ================================================================ measures
def measure_box(report, model):
    points = model.corners.reshape(-1, 3)
    low, high = points.min(0), points.max(0)
    report.size("bounding box, X to", high[0], OPEN_U)
    report.near("bounding box, lowest", low[2], SKIRT, 0.1)
    report.size("bounding box, highest", high[2], CAP_TOP)
    report.size("bounding box, X from", low[0], -49.4)
    report.size("bounding box, Y from", low[1], -46.2)
    report.size("bounding box, Y to", high[1], 46.2)
    caps = model.corners[model.material == model.material_named("zinc_cap")].reshape(-1, 3)
    report.near("caps, outer edges", caps[:, 1].max(), STRAIGHT_V + CAP_LIP_W, 0.01)
    report.near("one side mirrors the other", high[1] + low[1], 0, 0.001)


def measure_walls(report, probe):
    for u, z, target in ((20, 2, 81.4), (-31, 2, 70.2), (20, 12.2, 81.4)):
        across = [abs(probe.hit((u, 0, z), (0, way, 0))[0][1]) for way in (-1, 1)]
        report.size(f"clear width at u {u}, height {z}", sum(across), target)
    faces = [probe.hit((20, 0, z), (0, 1, 0))[0][1] for z in (1, 3.5)]
    report.near("inner wall at u 20, lean between heights 1 and 3.5", faces[1] - faces[0], 0, 0.02)
    report.size("back wall's inner face", probe.hit((-43, 20, 8), (-1, 0, 0))[0][0], BACK_U)
    report.size("angled wall's inner face, half way", probe.hit(((BEND_U + BAY_U) / 2, 0, 5), (0, 1, 0))[0][1], (STRAIGHT_V + BAY_V) / 2)
    down = lambda u, v: float(probe.hit((u, v, 40), (0, 0, -1))[0][2])
    for u, target in ((0, 13.7), (30, 13.7), (40, 9.4), (49.5, 5.2)):
        for way in (-1, 1):
            report.size(f"cap's top at u {u}, side {way:+d}", down(u, way * (STRAIGHT_V + CAP_OUT)), target)
    report.size("wall's top, rear bay", down(-38, BAY_V + WALL_THICK / 2), WALL_TOP)
    report.size("wall's top, back", down(BACK_U - WALL_THICK / 2, 0), WALL_TOP)
    # Between two cross bars, from the wall to the rail on the uprights.
    spots = [(-38 + s, way * (BAY_V + w)) for way in (-1, 1) for s in (-0.7, 0, 0.7) for w in (0.4, 1.0, 1.6, 2.2)]
    met = sum(probe.hit((*p, 40), (0, 0, -1)) is not None for p in spots)
    report.near("rear bays, rays down between two cross bars that meet something", met, 0, 0)
    for z in (4.6, 7.0, 9.5, 11.2):
        for way in (-1, 1):
            point, name, _ = probe.hit((20, 0, z), (0, way, 0))
            report.near(f"slot at u 20, height {z}, side {way:+d}: behind the inner face", abs(point[1]) - STRAIGHT_V, 0, 0.001)
            report.near(f"slot at u 20, height {z}, side {way:+d}: is dark_gap", int(name == "dark_gap"), 1, 0)
    plain = [probe.hit((u, 0, z), (0, 1, 0))[1] for u, z in ((20, 4.6 - 1), (20, 6), (20, 8.3), (20, 10.3), (20, 12.2), (-18, 7.0), (-31.0, 9.5))]
    report.near("places between slots and on the other walls that are zinc_panel", sum(name == "zinc_panel" for name in plain), 7, 0)


def measure_cap(report, model, probe, parts):
    """The cap's outer lip, its slanting dark underside, and what reaches up to it."""
    for way in (-1, 1):
        for u, target in ((0, 12.6), (40, 8.3)):
            met = (z for z in np.arange(target - 0.3, target + 0.3, 0.002) if probe.hit((u, way * 60, z), (0, -way, 0))[1] == "zinc_cap")
            report.near(f"cap's outer lip at u {u}, side {way:+d}", next(met, 0), target, 0.01)
        point, name, _ = probe.hit((0, way * (STRAIGHT_V + 1.5), 11), (0, 0, 1))
        report.near(f"cap's underside at u 0, w 1.5, side {way:+d}", point[2] if name == "dark_gap" else 0, 12.35, 0.02)
    frame = shapes(model, parts, "zinc_frame")
    p = np.concatenate(frame)
    p = p[(p[:, 0] > BEND_U + 0.05) & (np.abs(p[:, 1]) < STRAIGHT_V + CAP_LIP_W + 0.2)]
    over, w = p[:, 2] - np.array([spring(u) for u in p[:, 0]]), np.abs(p[:, 1]) - STRAIGHT_V
    curve = CAP_OUT + CAP_RADIUS * np.sqrt(1 - (np.maximum(over, CAP_LIP) / CAP_RISE) ** 2)
    report.at_most("frame proud of the cap's lip, farthest corner", float((w - curve)[over > 0.2].max()), 0.03)
    standing = [q for q in frame if q[:, 2].min() < SKIRT + 0.01 and np.abs(q[:, 1]).max() > STRAIGHT_V + 5 and q[:, 0].min() > BEND_U - 0.1]
    # The four corners at the top of each upright, above its bend.
    ends = [spot for q in standing for spot in np.unique(np.round(q[q[:, 2] > 5.4], 4), axis=0)]
    short = [z - underside(u, abs(v) - STRAIGHT_V) for u, v, z in ends]
    report.near("corners at the tops of the straight walls' uprights", len(short), 2 * 30 * 4, 0)
    report.near("uprights' tops over the cap's underside, lowest corner", min(short), INSIDE, 0.001)
    report.near("uprights' tops over the cap's underside, highest corner", max(short), INSIDE, 0.001)


def measure_lines(report, probe):
    """The three thin dark lines on the outer faces, and the panels between them."""
    for heights, wanted in (((4.92, 7.42, 9.18), "dark_gap"), ((4.6, 7.0, 9.5, 11.4), "zinc_panel")):
        for way in (-1, 1):
            hits = [probe.hit((20, way * 60, z), (0, -way, 0)) for z in heights]
            met = sum(name == wanted and abs(abs(p[1]) - STRAIGHT_V - WALL_THICK) < 0.001 for p, name, _ in hits)
            report.near(f"outer face at u 20, heights {heights}, side {way:+d}: {wanted}", met, len(heights), 0)
    ends = [probe.hit((u, 60, 7.42), (0, -1, 0))[1] for u in (2.9, 3.1)]
    report.near("a line's end at u 3", int(ends == ["zinc_panel", "dark_gap"]), 1, 0)


def measure_levels(report, model, parts):
    """That the walls have no level face between foot and top, and every level face hidden close behind an outer wall."""
    p = model.corners
    unit = normalised(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]))
    walls = max(parts, key=lambda q: q["volume"])["triangles"]
    level = [t for t in walls if abs(unit[t, 2]) > 0.99 and 1 < p[t, :, 2].mean() < 12]
    report.near("level faces of the walls between 1 and 12 m", len(level), 0, 0)
    measure.hidden_levels(report, model, LEVELS_LEFT)


def measure_floor(report, probe):
    """The dark floor under the cap: there beside the wall on the side of -v, and nothing on the other."""
    middle = (WALL_THICK + FLOOR_TOP[1][0]) / 2
    half = (BEND_U + BAY_U) / 2
    for side, target in ((-1, 0.45), (1, 0.0)):
        angled = angled_place(np.linalg.norm(np.array([half, (STRAIGHT_V + BAY_V) / 2]) - (BEND_U, STRAIGHT_V)), side)
        for name, place in (("u 40", straight_place(40, side)), ("u 0", straight_place(0, side)), ("half way along the angled wall", angled)):
            hit = probe.hit(place.at(middle, 0, 3), (0, 0, -1))
            top = 0.0 if hit is None else float(hit[0][2]) if hit[1] == "dark_gap" else 99
            report.near(f"floor under the cap at {name}, side {side:+d}: top", top, target, 0.02)


class Paint:
    """Reads the finished file's base colour at a point of a face, in linear light."""

    def __init__(self, model):
        self.model = model
        self.pictures = [textures.to_linear(model.picture(i)) for i in range(len(model.images))]

    def at(self, hit):
        point, _, triangle = hit
        model = self.model
        weights = np.linalg.lstsq(np.column_stack(model.corners[triangle]), point, rcond=None)[0]
        look = model.materials[model.material[triangle]]["pbrMetallicRoughness"]
        colour = np.array(look.get("baseColorFactor", (1, 1, 1, 1))[:3]) * (weights @ model.colours[triangle])
        if "baseColorTexture" not in look:
            return colour
        picture = self.pictures[model.json["textures"][look["baseColorTexture"]["index"]]["source"]]
        (u, v), (height, width) = weights @ model.uvs[triangle] % 1, picture.shape[:2]
        return colour * picture[min(int((1 - v) * height), height - 1), min(int(u * width), width - 1)]


def lightness(linear):
    """L* of a linear colour."""
    y = float(np.asarray(linear) @ (0.2126, 0.7152, 0.0722))
    return 116 * y ** (1 / 3) - 16 if y > 0.008856 else 903.3 * y


def measure_materials(report, model):
    for key, (name, colour, rough, shine) in PAINTS.items():
        made = model.materials[model.material_named(name)]
        look = made["pbrMetallicRoughness"]
        specular = made.get("extensions", {}).get("KHR_materials_specular", {}).get("specularColorFactor", (1, 1, 1))
        report.near(f"{name}: roughness", look.get("roughnessFactor", 1), rough, 0.001)
        report.near(f"{name}: metallic", look.get("metallicFactor", 1), 0, 0)
        report.near(f"{name}: reflection", specular[0], shine, 0.01)
        drawn = key in ("panel", "cap")
        report.near(f"{name}: has a colour image and a normal map", ("baseColorTexture" in look) + ("normalTexture" in made), 2 * drawn, 0)
        if not drawn:
            off = textures.to_srgb(look["baseColorFactor"][:3]) - textures.rgb(colour)
            report.at_most(f"{name}: farthest channel from {colour}, of 255", np.abs(off).max() * 255, 1)
    parts = [part for mesh in model.json["meshes"] for part in mesh["primitives"]]
    odd = sum(("TANGENT" in part["attributes"]) != ("normalTexture" in model.materials[part["material"]]) for part in parts)
    report.near("materials with tangents but no normal map, or the other way round", odd, 0, 0)
    report.near("glow images", sum("emissiveTexture" in m for m in model.materials), 0, 0)


def measure_colour(report, model, probe):
    """The colours as they stand in the file: panels, joints, cap, deflector, and the darkening at the ground."""
    paint = Paint(model)
    inside = lambda u, z, way=1: paint.at(probe.hit((u, 0, z), (0, way, 0)))
    middles = STRAIGHT_LEGS[7:20] + 0.9
    panels = [inside(u, z, way) for u in middles for z in (3.2, 5.8, 8.2, 10.2, 11.85) for way in (-1, 1)]
    off = textures.to_srgb(np.median(panels, axis=0)) - textures.rgb(PANEL)
    report.at_most(f"inner panels, median: farthest channel from {PANEL}, of 255", np.abs(off).max() * 255, 3)
    light = [lightness(p) for p in panels]
    report.at_most("spread between inner panels, L*, with the zinc's mottling", max(light) - min(light), 3.0)
    report.at_least("spread between inner panels, L*", max(light) - min(light), 1.2)
    leg = STRAIGHT_LEGS[8]
    drop = lightness(inside(leg + 0.3, 5.8)) - lightness(inside(leg, 5.8))
    wanted = lightness(textures.to_linear(textures.rgb(PANEL))) - lightness(textures.to_linear(textures.rgb(PANEL) * JOINT))
    report.near("upright joint on a leg's line, L* under its panel", drop, wanted, 1.5)
    for name, hit, colour in (
        ("cap", probe.hit((STRAIGHT_LEGS[8] + 0.9, STRAIGHT_V + CAP_OUT, 40), (0, 0, -1)), CAP),
        ("deflector", probe.hit((-20, 1.8, 6), (-1, 0, 0)), PANEL),
    ):
        off = textures.to_srgb(paint.at(hit)) - textures.rgb(colour)
        report.at_most(f"{name}: farthest channel from {colour}, of 255", np.abs(off).max() * 255, 2)
    # Between two legs, so both lie in the middle of a panel.
    foot = inside(STRAIGHT_LEGS[8] + 0.9, 0.05) @ np.ones(3) / (inside(STRAIGHT_LEGS[8] + 0.9, 2.0) @ np.ones(3))
    report.near("wall 0.05 m above the ground, part of its light at 2 m", foot, 0.59, 0.03)


def shapes(model, parts, material):
    """The corners of every separate shape of one material."""
    wanted = model.material_named(material)
    return [model.corners[p["triangles"]].reshape(-1, 3) for p in parts if model.material[p["triangles"][0]] == wanted]


def measure_legs(report, model, parts):
    """How many legs stand at each wall, and how far the worst is from its place."""
    down = [q for q in shapes(model, parts, "zinc_frame") if q[:, 2].min() < SKIRT + 0.01]
    feet = np.array([(q[q[:, 2] < SKIRT + 0.01].min(0) + q[q[:, 2] < SKIRT + 0.01].max(0))[:2] / 2 for q in down])
    foot_w, groups = SIDE_LINE[0][0], {}
    for u, v in feet:
        side = 1 if v > 0 else -1
        if u < BACK_U - BACK_LINE[0][0] + 0.1:
            groups.setdefault("back wall", []).append(v)
        elif abs(abs(v) - STRAIGHT_V - foot_w) < 0.01:
            groups.setdefault(f"straight wall, side {side:+d}", []).append(u)
        elif abs(abs(v) - BAY_V - foot_w) < 0.01:
            groups.setdefault(f"rear bay, side {side:+d}", []).append(u)
        elif abs(v) > BAY_V:
            start = angled_place(0, side)
            groups.setdefault(f"angled wall, side {side:+d}", []).append((np.array([u, v]) - start.foot) @ start.along)
    wanted = {"back wall": (39, -34.8, 34.8)}
    for side in ("+1", "-1"):
        wanted[f"straight wall, side {side}"] = (30, -8.6, 44.6)
        wanted[f"angled wall, side {side}"] = (11, 1.61, 19.91)
        wanted[f"rear bay, side {side}"] = (9, -44.4, -29.76)
    for name, (count, first, last) in wanted.items():
        found = np.sort(groups.get(name, [0.0]))
        report.near(f"legs, {name}", len(found), count, 0)
        report.near(f"legs, {name}: farthest from its place", np.abs(found - np.linspace(first, last, len(found))).max(), 0, 0.02)


def measure_frame(report, model, probe, parts):
    """The rails' faces, the braces between them, the uprights' tops and the sloping sheets."""
    frame = shapes(model, parts, "zinc_frame")
    for z in SIDE_RAILS:
        target = skin(SIDE_LINE, z)[0][0] + STRAIGHT_V
        for way in (-1, 1):
            point, name, _ = probe.hit((10.7, way * 60, z), (0, -way, 0))
            report.near(f"side rail at {z} m, side {way:+d}: outer face", abs(point[1]) - target if name == "zinc_frame" else 99, 0.1, 0.03)
    for z in BACK_RAILS:
        point, name, _ = probe.hit((-60, 10.1, z), (1, 0, 0))
        report.near(f"back rail at {z} m: outer face", BACK_U - point[0] - skin(BACK_LINE, z)[0][0] if name == "zinc_frame" else 99, 0.1, 0.03)
    slim = [q for q in frame if len(q) == 36 and 1.4 < np.ptp(q[:, 2]) < 2.8 and q[:, 2].min() > -0.2]
    # Six tiers at the side walls, four where the cap cuts them at u 39.1, and five at the back wall, two bars in each.
    for z in SIDE_RAILS:
        rails = [q for q in frame if np.abs(q[:, 2] - z).max() < 0.13 and q[:, 0].max() > 20]
        far = [q[:, 0].max() for q in rails]
        report.near(f"end of the side rails at {z} m, both sides", max(far), {7.58: 41.04, 10.0: 35.54}.get(z, 44.71), 0.01)
        report.near(f"side rails at {z} m", len(far), 2, 0)
    report.near("cross braces", len(slim), 2 * (2 * (6 * 6 + 4) + 5 * 3), 0)
    over = [probe.hit((u, way * (STRAIGHT_V + SIDE_LINE[1][0]), 40), (0, 0, -1))[1] for u in STRAIGHT_LEGS for way in (-1, 1)]
    report.near("uprights whose top shows over the cap", sum(name != "zinc_cap" for name in over), 0, 0)
    for way in (-1, 1):
        point, name, _ = probe.hit((19.8, way * (STRAIGHT_V + 3.0), 6), (0, 0, -1))
        report.near(f"sloping sheet at w 3.0, side {way:+d}", point[2] if name == "zinc_panel" else 0, 2.24, 0.05)


def measure_arms(report, model, parts):
    boxes = np.array([(q.min(0) + q.max(0)) / 2 for q in shapes(model, parts, "dark_gap") if np.ptp(q, axis=0).max() < 1])
    report.near("lamp arms", len(boxes), 22, 0)
    for side in (-1, 1):
        for z, places in ARMS:
            found = np.sort(boxes[(boxes[:, 1] * side > 0) & (np.abs(boxes[:, 2] - z) < 0.01), 0])
            off = np.abs(found - np.sort(places)).max() if len(found) == len(places) else 99
            report.near(f"lamp arms at {z} m, side {side:+d}: farthest from its u", off, 0, 0.05)


def measure_deflector(report, model, probe, parts):
    for v in (0, 20, -20):
        report.near(f"deflector's front at height 3.0, v {v}", probe.hit((-20, v, 3), (-1, 0, 0))[0][0], -36.7, 0.1)
    body = next(q for q in shapes(model, parts, "zinc_cap") if q[:, 0].max() < BAY_U)
    for name, part, target in (("middle", np.abs(body[:, 1]) < MIDDLE_V + 0.01, 10.5), ("sides", np.abs(body[:, 1]) > DEFLECTOR_V - 0.01, 5.65)):
        report.near(f"deflector's top, {name}", body[part][:, 2].max(), target, 0.05)
    report.near("deflector, half length", body[:, 1].max(), DEFLECTOR_V, 0.01)
    standing = [q for q in shapes(model, parts, "zinc_frame") if q[:, 2].min() < SKIRT + 0.01]
    posts = [q for q in standing if np.abs(q[:, 1]).max() < DEFLECTOR_V and BACK_U < q[:, 0].min()]
    report.near("posts behind the deflector", len(posts), 19 + 5, 0)
    tops = {(p[1] * 0.9999, p[2] - 0.02) for q in posts for p in np.round(q[q[:, 2] > 1.5], 3)}
    through = sum(probe.hit((-20, v, z), (-1, 0, 0))[1] != "zinc_cap" for v, z in tops)
    report.near("posts that come out of the deflector's front", through, 0, 0)


def measure_enclosure(path, out):
    model = glb.Glb(path)
    report, probe = measure.Report(), measure.Probe(model)
    measure.standard(report, model, 40_000, megabytes=3, side=1024, images=4, materials=4)
    report.near("images", len(model.images), 4, 0)
    measure_box(report, model)
    measure_walls(report, probe)
    measure_lines(report, probe)
    parts = measure.shells(model)
    measure_cap(report, model, probe, parts)
    measure_materials(report, model)
    measure_colour(report, model, probe)
    measure_deflector(report, model, probe, parts)
    measure_legs(report, model, parts)
    measure_frame(report, model, probe, parts)
    measure_arms(report, model, parts)
    measure_levels(report, model, parts)
    measure_floor(report, probe)
    report.near("materials that give light", sum(max(m.get("emissiveFactor", (0, 0, 0))) > 0 for m in model.materials), 0, 0)
    report.write(out)
    return report


# ================================================================ stills
def bearing(b):
    return views.turn_of(b, AXIS)


NOON, MORNING, EVENING = (bearing(180), 50), (bearing(130), 40), (bearing(255), 30)
TIMES, CROP = 10, (2060, 1450, 2230, 1520)  # the part of the photo of August 2022 round the pen, drawn so many times larger
AUGUST = views.photo(
    (3332.9, 2000.5, 1245.4), -144.77, -14.23, 1.54, 3310 * TIMES, (3840 * TIMES, 2560 * TIMES), tuple(c * TIMES for c in CROP)
)  # brief, view 10
# The photo of 15 March 2019, solved from the outline's corners: error 1 px at 1920 px, 0.3 m.
MARCH = views.photo((-414.1, -184.1, 4.0), -2.57, -9.76, 4.85, 1680 * 4, (1920 * 4, 1440 * 4), (0, 290 * 4, 420 * 4, 410 * 4))
VIEWS = {
    "13_from_cab_60": {"at": (1.7, 868, 69), "target": (0, 0, 6), "view": 60, "size": (1600, 900), "light": NOON},
    "13_from_cab_15": {"at": (1.7, 868, 69), "target": (0, 0, 6), "view": 15, "size": (1600, 900), "light": NOON},
    "10_air": {**AUGUST, "light": NOON},
    "11_taxiway_310": {"at": (310, 95, 6), "target": (0, 0, 5), "view": 60, "size": (1600, 900), "light": MORNING},
    "11_night_310": {"at": (310, 95, 6), "target": (0, 0, 5), "view": 60, "size": (1600, 900), "night": True},
    "11_taxiway_340": {"at": (340, 95, 6), "target": (0, 0, 5), "view": 60, "size": (1600, 900), "light": EVENING},
    "12_outside": {"at": (105, 450, 4), "target": (0, 0, 6), "view": 20, "size": (1600, 700), "light": (bearing(100), 9)},
    "12_photo": {**MARCH, "light": (bearing(100), 9)},
    "12_close_frame": {"eye": (12, -64, 5), "target": (17, -44, 6.5), "view": 60, "size": (1500, 1000), "light": (bearing(70), 25)},
    "12_close_feet": {"eye": (12, -52, 1.7), "target": (17, -44, 2.6), "view": 60, "size": (1500, 1000), "light": (bearing(70), 25)},
    "12_close_bend": {"eye": (-10, -62, 8), "target": (-15, -42, 7), "view": 60, "size": (1500, 1000), "light": (bearing(70), 25)},
    "12_close_corner": {"eye": (-66, -56, 9), "target": (-42, -36, 7), "view": 55, "size": (1500, 1000), "light": (bearing(100), 25)},
    "12_close_bay_top": {"eye": (-40, -50, 20), "target": (-35, -36, 11.5), "view": 60, "size": (1500, 1000), "light": (bearing(70), 35)},
    "12_close_fall": {"eye": (46, -60, 7), "target": (39, -43, 6), "view": 60, "size": (1500, 1000), "light": (bearing(70), 25)},
    "11_close_slots": {"eye": (30, 27, 6), "target": (22, 41, 8), "view": 60, "size": (1500, 1000), "light": (bearing(60), 35)},
    "11_close_slot_end": {"eye": (44, 28, 6), "target": (38, 41, 7), "view": 50, "size": (1500, 1000), "light": (bearing(60), 35)},
    "11_close_bend": {"eye": (-4, 26, 7), "target": (-11, 41, 8.5), "view": 55, "size": (1500, 1000), "light": (bearing(60), 35)},
    "15_posts": {"eye": (-44, 24, 7), "target": (-39, 4, 4), "view": 65, "size": (1500, 1000), "light": NOON},
    "14_plan": {"eye": (0, 0, 300), "yaw": bearing(0), "pitch": -90, "flat": 150, "size": (1500, 1500), "light": NOON},
    "15_cap_end": {"eye": (-8, 14, 22), "target": (-30, 37, 11), "view": 50, "size": (1400, 1000), "light": NOON},
    "15_deflector": {"eye": (-10, 26, 9), "target": (-40, -4, 4), "view": 60, "size": (1400, 1000), "light": (bearing(320), 35)},
    "15_open_end": {"eye": (66, 30, 5), "target": (40, 42, 5), "view": 55, "size": (1400, 1000), "light": EVENING},
}
VIEWS["0_outline_10"] = {**AUGUST, "silhouette": True, "overcast": True}  # an even sky, for the clear one is black below the horizon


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
    "id": "run-up-enclosure",
    "modelFile": "run-up-enclosure.glb",
    "scale": 1,
    "position": {"lat": LATITUDE, "lon": LONGITUDE, "height": 0, "rotation": AXIS},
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
    path = out / "run-up-enclosure.glb"
    if not wanted.no_build:
        views.clear_scene()
        glb.export([build()], path)
    report = measure_enclosure(path, out / "run_up_enclosure_measures.json")
    if wanted.views:
        render(path, out, wanted.views.split(","))
    if wanted.install:
        if report.failed:
            raise SystemExit("not installed: a measure failed")
        manifest.install(REPO / "src-tauri" / "mods" / "tc3d-scenery" / "KOAK", "KOAK", path, ENTRY)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
